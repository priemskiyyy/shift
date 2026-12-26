import { expect, test } from "vitest";
import { z } from "zod";

import type { SubmissionOptions } from "src/types/SubmissionOptions";
import type { TaskOwner } from "src/types/TaskOwner";
import { accepted } from "src/mock/accepted";
import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { createShift } from "src/utils/Shift.fixture";
import { ShiftError } from "src/utils/ShiftError";
import { task } from "src/utils/task";

const configuration = {
  concurrency: 1,
  capacity: 100,
  installation: null,
  requireBinding: false,
};

test("a long handler keeps its lease alive with a heartbeat every fifteen seconds", async () => {
  const runtime = createMockRuntime();

  let finish = () => {};

  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });

  const jobs = createShift({
    namespace: "heartbeat",
    runtime,
    tasks: { work: task({ version: 1, run: () => pending }) },
  });

  const job = accepted(await jobs.task("work").enqueue());

  const leaseExpiry = async () => {
    const explanation = await job.explain();

    if (explanation.status !== "ready") {
      return null;
    }

    return explanation.execution.lease.expires;
  };

  const run = jobs.run({ budget: { seconds: 60 } });

  await runtime.flush();
  expect(await leaseExpiry()).toBe(1_060_000);
  await runtime.advance(15_000);
  expect(await leaseExpiry()).toBe(1_075_000);
  await runtime.advance(15_000);
  expect(await leaseExpiry()).toBe(1_090_000);
  await runtime.advance(15_000);
  expect(await leaseExpiry()).toBe(1_105_000);
  finish();
  await run;
  expect(await job.read()).toMatchObject({ value: { state: "succeeded" } });
  await jobs.dispose();
});

test("a run recovers the lease of a process that died and then executes the job", async () => {
  const runtime = createMockRuntime();
  const queue = createMockQueue();
  let calls = 0;

  const jobs = createShift({
    namespace: "dead-lease",
    runtime,
    queue,
    tasks: {
      work: task({
        version: 1,
        run: () => {
          calls += 1;
        },
      }),
    },
  });

  const job = accepted(await jobs.task("work").enqueue());
  const session = await queue.open({ namespace: "dead-lease", configuration });
  const stored = await session.readJob(job.id);

  if (stored === null) {
    throw new Error("The accepted job disappeared.");
  }

  // Another process claims the job and dies, so only its lease remains.
  await session.claim({
    job: stored,
    task: stored.task,
    runner: { id: "dead-process" },
    execution: { id: "dead-process:execution" },
    at: runtime.now(),
    duration: 1000,
  });

  try {
    expect((await jobs.run()).started).toBe(0);
    expect(await job.read()).toMatchObject({ value: { state: "running" } });

    await runtime.advance(1001);
    await jobs.run();
    expect(await job.read()).toMatchObject({
      value: { state: "queued", counts: { interruption: 1 } },
    });
    expect(calls).toBe(0);

    await runtime.advance(1000);
    expect((await jobs.run()).succeeded).toBe(1);
    expect(calls).toBe(1);
  } finally {
    await session.close();
    await jobs.dispose();
  }
});

test("cancelling a running job aborts its signal and revokes its authority", async () => {
  const runtime = createMockRuntime();
  let aborted = false;
  let authority = "";

  const jobs = createShift({
    namespace: "cancel-running",
    runtime,
    tasks: {
      work: task({
        version: 1,
        run: async (_input, context) => {
          await new Promise<void>((resolve) => {
            context.signal.addEventListener("abort", () => {
              aborted = true;
              resolve();
            });
          });

          authority = await context.assertCurrent().then(
            () => "current",
            (error: Error) => {
              if (error instanceof ShiftError) {
                return error.code;
              }

              return "not-a-shift-error";
            },
          );
        },
      }),
    },
  });

  const job = accepted(await jobs.task("work").enqueue());
  const run = jobs.run();

  await runtime.flush();
  expect(await job.cancel()).toMatchObject({ status: "requested" });
  await runtime.flush();
  expect(aborted).toBe(true);
  await run;
  expect(authority).toBe("INTERRUPTED");
  expect(await job.read()).toMatchObject({ value: { state: "cancelled" } });
  await jobs.dispose();
});

test("revoking an owner aborts its running handler and cancels the job", async () => {
  const runtime = createMockRuntime();
  let aborted = false;

  const jobs = createShift({
    namespace: "revoke-running",
    runtime,
    tasks: {
      work: task({
        version: 1,
        input: z.string(),
        owned: true,
        run: async (_input, context) => {
          await new Promise<void>((resolve) => {
            context.signal.addEventListener("abort", () => {
              aborted = true;
              resolve();
            });
          });
        },
      }),
    },
  });

  const owner = await jobs.owners.activate({
    key: ["account"],
    generation: "one",
  });

  const job = accepted(await jobs.task("work").enqueue("account", { owner }));
  const run = jobs.run();

  await runtime.flush();
  await owner.revoke();
  await runtime.flush();
  expect(aborted).toBe(true);
  await run;
  expect(await job.read()).toMatchObject({ value: { state: "cancelled" } });
  await jobs.dispose();
});

test("enqueue refuses a missing, unexpected, paused or revoked owner", async () => {
  const jobs = createShift({
    namespace: "owners",
    tasks: {
      owned: task({
        version: 1,
        input: z.string(),
        owned: true,
        run: () => {},
      }),
      plain: task({ version: 1, run: () => {} }),
    },
  });

  const alice = await jobs.owners.activate({
    key: ["alice"],
    generation: "one",
  });

  expect(
    // @ts-expect-error an owned task requires its owner at compile time too.
    await jobs.task("owned").enqueue("alice"),
  ).toMatchObject({ status: "rejected", error: { code: "OWNER_CONFLICT" } });
  expect(
    // @ts-expect-error a plain task declares no owner.
    await jobs.task("plain").enqueue({ owner: alice }),
  ).toMatchObject({ status: "rejected", error: { code: "OWNER_CONFLICT" } });

  await alice.pause();
  expect(
    await jobs.task("owned").enqueue("alice", { owner: alice }),
  ).toMatchObject({ status: "rejected", error: { code: "OWNER_CONFLICT" } });
  await alice.resume();
  expect(
    await jobs.task("owned").enqueue("alice", { owner: alice }),
  ).toMatchObject({ status: "accepted" });
  await alice.revoke();
  expect(
    await jobs.task("owned").enqueue("alice", { owner: alice }),
  ).toMatchObject({ status: "rejected", error: { code: "OWNER_REVOKED" } });
  await jobs.dispose();
});

test("the same dedupe key under two owners gives two jobs, and a repeat by one owner joins its own", async () => {
  const jobs = createShift({
    namespace: "owner-dedupe",
    tasks: {
      sync: task({
        version: 1,
        input: z.string(),
        owned: true,
        run: () => {},
      }),
    },
  });

  const alice = await jobs.owners.activate({
    key: ["alice"],
    generation: "one",
  });

  const bob = await jobs.owners.activate({ key: ["bob"], generation: "one" });

  const dedupe = {
    key: ["refresh"],
    mode: "join-pending",
  } satisfies SubmissionOptions["dedupe"];

  const first = accepted(
    await jobs.task("sync").enqueue("alice", { owner: alice, dedupe }),
  );

  const other = accepted(
    await jobs.task("sync").enqueue("bob", { owner: bob, dedupe }),
  );

  const again = accepted(
    await jobs.task("sync").enqueue("alice", { owner: alice, dedupe }),
  );

  expect(other.id).not.toBe(first.id);
  expect(again.id).toBe(first.id);
  await jobs.dispose();
});

test("an owned handler reads the owner key and generation its job was enqueued under", async () => {
  let seen: TaskOwner | null = null;

  const jobs = createShift({
    namespace: "owner-context",
    tasks: {
      work: task({
        owned: true,
        run: (_input, context) => {
          seen = context.owner;
        },
      }),
    },
  });

  const owner = await jobs.owners.activate({
    key: ["account", 7, true, null],
    generation: "g1",
  });

  const job = accepted(await jobs.task("work").enqueue({ owner }));

  await jobs.run();
  expect(seen).toEqual({ key: ["account", 7, true, null], generation: "g1" });

  // The handle, the view and the handler all describe an owner the same way.
  expect(owner.key).toEqual(["account", 7, true, null]);
  expect(owner.generation).toBe("g1");

  const view = await job.read();

  if (view.status !== "ready") {
    throw new Error("The job did not load.");
  }

  expect(view.value.owner).toEqual({
    key: ["account", 7, true, null],
    generation: "g1",
  });
  expect(Object.isFrozen(view.value.owner?.key)).toBe(true);
  await jobs.dispose();
});

test("a job enqueued before its task became owned is quarantined instead of running without an owner", async () => {
  const runtime = createMockRuntime();
  const queue = createMockQueue();
  const owners: Array<TaskOwner | null> = [];

  const before = createShift({
    namespace: "became-owned",
    runtime,
    queue,
    tasks: { work: task({ version: 1, run: () => {} }) },
  });

  const job = accepted(await before.task("work").enqueue());

  await before.dispose();

  const after = createShift({
    namespace: "became-owned",
    runtime,
    queue,
    tasks: {
      work: task({
        version: 2,
        owned: true,
        migrations: { 1: ({ input, checkpoint }) => ({ input, checkpoint }) },
        run: (_input, context) => {
          owners.push(context.owner);
        },
      }),
    },
  });

  expect(await after.run()).toMatchObject({ started: 0, quarantined: 1 });
  expect(owners).toEqual([]);

  expect(await after.job(job.id).read()).toMatchObject({
    value: { state: "quarantined", error: { code: "OWNER_REQUIRED" } },
  });
  await after.dispose();
});
