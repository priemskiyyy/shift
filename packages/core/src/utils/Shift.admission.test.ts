import { expect, test } from "vitest";

import type { NetworkProvider } from "src/types/NetworkProvider";
import type { SubmissionOptions } from "src/types/SubmissionOptions";
import { accepted } from "src/mock/accepted";
import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

type Evidence = Awaited<ReturnType<NetworkProvider["read"]>>;

test("an unmetered task waits for an unmetered link while an online task runs on any link", async () => {
  let evidence: Evidence = { online: true, unmetered: false };
  let online = 0;
  let unmetered = 0;

  const jobs = createShift({
    namespace: "network-constraints",
    network: { read: async () => evidence, subscribe: () => () => {} },
    tasks: {
      online: task({
        version: 1,
        constraints: { network: "online" },
        run: () => {
          online += 1;
        },
      }),
      unmetered: task({
        version: 1,
        constraints: { network: "unmetered" },
        run: () => {
          unmetered += 1;
        },
      }),
    },
  });

  accepted(await jobs.task("online").enqueue());
  accepted(await jobs.task("unmetered").enqueue());

  expect((await jobs.run()).started).toBe(1);
  expect({ online, unmetered }).toEqual({ online: 1, unmetered: 0 });

  evidence = { online: true, unmetered: "unknown" };
  expect((await jobs.run()).started).toBe(0);

  evidence = { online: true, unmetered: true };
  expect((await jobs.run()).started).toBe(1);
  expect({ online, unmetered }).toEqual({ online: 1, unmetered: 1 });
  await jobs.dispose();
});

test("a network provider that never answers fails closed and reports the unavailable condition", async () => {
  const runtime = createMockRuntime();
  let calls = 0;

  const jobs = createShift({
    namespace: "network-hang",
    runtime,
    network: {
      read: () => new Promise<Evidence>(() => {}),
      subscribe: () => () => {},
    },
    tasks: {
      work: task({
        version: 1,
        constraints: { network: "online" },
        run: () => {
          calls += 1;
        },
      }),
    },
  });

  accepted(await jobs.task("work").enqueue());

  const run = jobs.run();

  await runtime.advance(1001);
  expect((await run).started).toBe(0);
  expect(calls).toBe(0);
  expect(jobs.diagnostics.get()).toContainEqual(
    expect.objectContaining({ code: "CONDITION_UNAVAILABLE" }),
  );
  await jobs.dispose();
});

test("a full page exposes the cursor of its last job and the final page exposes none", async () => {
  const jobs = createShift({
    namespace: "paging",
    tasks: { work: task({ version: 1, run: () => {} }) },
  });

  const created: string[] = [];

  for (let index = 0; index < 5; index += 1) {
    created.push(accepted(await jobs.task("work").enqueue()).id);
  }

  const newest = [...created].reverse();
  const first = await jobs.query({ limit: 2 }).read();

  if (first.status !== "ready" || first.value.next === null) {
    throw new Error("A full page must expose a cursor.");
  }

  expect(first.value.items.map((item) => item.id)).toEqual(newest.slice(0, 2));

  const second = await jobs.query({ limit: 2, after: first.value.next }).read();

  if (second.status !== "ready" || second.value.next === null) {
    throw new Error("A full page must expose a cursor.");
  }

  expect(second.value.items.map((item) => item.id)).toEqual(newest.slice(2, 4));

  const last = await jobs.query({ limit: 2, after: second.value.next }).read();

  expect(last).toMatchObject({ status: "ready", value: { next: null } });

  if (last.status !== "ready") {
    throw new Error("The final page did not load.");
  }

  expect(last.value.items.map((item) => item.id)).toEqual(newest.slice(4));
  await jobs.dispose();
});

test("a request finds its job again after its task changed its retries, its network and its timeout, and the job keeps its own", async () => {
  const runtime = createMockRuntime();
  const queue = createMockQueue();

  const run = () => {
    throw new Error("The server said no.");
  };

  const before = createShift({
    namespace: "changed-policy",
    runtime,
    queue,
    tasks: { work: task({ run }) },
  });

  const request = { request: { id: "same" } };
  const stored = accepted(await before.task("work").enqueue(request));

  await before.dispose();

  const after = createShift({
    namespace: "changed-policy",
    runtime,
    queue,
    network: {
      read: async () => ({ online: false, unmetered: false }),
      subscribe: () => () => {},
    },
    tasks: {
      work: task({
        retry: { maxRetries: 5 },
        constraints: { network: "online" },
        timeout: { seconds: 1 },
        run,
      }),
    },
  });

  const found = accepted(await after.task("work").enqueue(request));

  expect(found.id).toBe(stored.id);

  // It runs although the phone is offline, and its first error is final, as it was when the job was stored.
  await after.run();
  expect(await found.read()).toMatchObject({
    value: { state: "failed", counts: { failure: 1 } },
  });
  await after.dispose();
});

test("reusing a request id with a changed priority, effect, delay or dedupe mode is a submission conflict", async () => {
  const jobs = createShift({
    namespace: "envelope",
    tasks: { work: task({ version: 1, run: () => {} }) },
  });

  const options = {
    request: { id: "same" },
    priority: 1,
    effect: { key: "charge" },
    timing: { delay: { seconds: 5 } },
    dedupe: { key: ["account"], mode: "join-pending" },
  } satisfies SubmissionOptions;

  const original = accepted(await jobs.task("work").enqueue(options));

  expect(accepted(await jobs.task("work").enqueue(options)).id).toBe(
    original.id,
  );

  const conflict = {
    status: "rejected",
    error: { code: "SUBMISSION_CONFLICT" },
  };

  expect(
    await jobs.task("work").enqueue({ ...options, priority: 2 }),
  ).toMatchObject(conflict);
  expect(
    await jobs.task("work").enqueue({ ...options, effect: { key: "refund" } }),
  ).toMatchObject(conflict);
  expect(
    await jobs
      .task("work")
      .enqueue({ ...options, timing: { delay: { seconds: 6 } } }),
  ).toMatchObject(conflict);
  expect(
    await jobs.task("work").enqueue({
      ...options,
      dedupe: { key: ["account"], mode: "join-active" },
    }),
  ).toMatchObject(conflict);
  await jobs.dispose();
});
