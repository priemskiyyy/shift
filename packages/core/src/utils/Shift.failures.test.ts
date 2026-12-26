import { expect, test } from "vitest";
import { z } from "zod";

import { accepted } from "src/mock/accepted";
import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { createShift } from "src/utils/Shift.fixture";
import { ShiftError } from "src/utils/ShiftError";
import { task } from "src/utils/task";

test("heartbeat failure ends authority while physical work retains its reservation", async () => {
  const runtime = createMockRuntime();
  const memory = createMockQueue();

  let finish = () => {};

  let checkpoint = async () => {};

  let aborted = false;

  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });

  const jobs = createShift({
    namespace: "heartbeat",
    runtime,
    queue: {
      ...memory,
      open: async (request) => {
        const session = await memory.open(request);

        session.renew = async () => {
          throw new ShiftError({
            code: "QUEUE_IO",
            message: "Injected heartbeat failure.",
          });
        };

        return session;
      },
    },
    tasks: {
      work: task({
        version: 1,
        checkpoint: z.number(),
        run: (_input, context) => {
          checkpoint = () => context.saveCheckpoint(1);
          context.signal.addEventListener("abort", () => {
            aborted = true;
          });

          return pending;
        },
      }),
    },
  });

  accepted(await jobs.task("work").enqueue());

  const run = jobs.run({ budget: { seconds: 30 } });

  await runtime.advance(15_001);
  await run;
  expect(aborted).toBe(true);
  await expect(checkpoint()).rejects.toMatchObject({ code: "INTERRUPTED" });
  expect(jobs.diagnostics.get()).toContainEqual(
    expect.objectContaining({ code: "PHYSICAL_EXECUTION_UNRESOLVED" }),
  );
  expect((await jobs.run()).started).toBe(0);
  finish();
  await runtime.flush();
  await jobs.dispose();
});

test("checkpoint failure prevents a success acknowledgement and leaves recovery metadata", async () => {
  const runtime = createMockRuntime();
  const memory = createMockQueue();

  const jobs = createShift({
    namespace: "checkpoint-failure",
    runtime,
    queue: {
      ...memory,
      open: async (request) => {
        const session = await memory.open(request);

        session.checkpoint = async () => {
          throw new ShiftError({
            code: "QUEUE_IO",
            message: "Injected checkpoint failure.",
          });
        };

        return session;
      },
    },
    tasks: {
      work: task({
        version: 1,
        checkpoint: z.number(),
        run: (_input, context) => {
          context.saveCheckpoint(1).catch(() => {});
        },
      }),
    },
  });

  const job = accepted(await jobs.task("work").enqueue());

  expect((await jobs.run()).stale).toBe(1);
  expect(await job.read()).toMatchObject({
    value: {
      state: "running",
      effect: { outcome: "unknown" },
      counts: { failure: 0 },
    },
  });
  expect(jobs.diagnostics.get()).toContainEqual(
    expect.objectContaining({ code: "COMPLETION_UNCONFIRMED" }),
  );
  await jobs.dispose();
});

test("settlement persistence failure never reruns application code as a database retry", async () => {
  const runtime = createMockRuntime();
  const memory = createMockQueue();
  let calls = 0;

  const jobs = createShift({
    namespace: "settlement-failure",
    runtime,
    queue: {
      ...memory,
      open: async (request) => {
        const session = await memory.open(request);

        session.settle = async () => {
          throw new ShiftError({
            code: "SUBMISSION_UNKNOWN",
            message: "Injected commit failure.",
          });
        };

        return session;
      },
    },
    tasks: {
      work: task({
        version: 1,
        run: () => {
          calls += 1;
        },
      }),
    },
  });

  accepted(await jobs.task("work").enqueue());
  expect((await jobs.run()).stale).toBe(1);
  expect(calls).toBe(1);
  await jobs.dispose();
});

test("progress is throttled while checkpoint and authority operations stay independent", async () => {
  const runtime = createMockRuntime();

  let finish = () => {};

  let derive = "";
  let shouldYield = () => false;

  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });

  const jobs = createShift({
    namespace: "progress",
    runtime,
    tasks: {
      work: task({
        version: 1,
        run: async (_input, context) => {
          await context.assertCurrent();
          derive = context.effect.derive(["page", 2]);
          shouldYield = context.shouldYield;
          context.reportProgress({ completed: 1, total: 10 });
          context.reportProgress({ completed: 2, total: 10 });
          context.reportProgress({ completed: 3, total: 10 });
          await pending;
        },
      }),
    },
  });

  const job = accepted(
    await jobs.task("work").enqueue({ effect: { key: "logical-operation" } }),
  );

  const run = jobs.run();

  await runtime.flush();
  expect(await job.read()).toMatchObject({
    value: { progress: { completed: 1 } },
  });
  expect(derive).toContain("logical-operation");
  await runtime.advance(1000);
  expect(await job.read()).toMatchObject({
    value: { progress: { completed: 3 } },
  });
  expect(shouldYield()).toBe(false);
  await runtime.advance(16_500);
  expect(shouldYield()).toBe(true);
  finish();
  await run;
  expect(await job.read()).toMatchObject({ value: { state: "succeeded" } });
  await jobs.dispose();
});

test("explicit deferral waits for its eligibility without consuming failure retries", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "defer",
    runtime,
    tasks: {
      locked: task({
        version: 1,
        run: (_input, context) =>
          context.defer({ reason: "credentials-locked" }),
      }),
    },
  });

  const job = accepted(await jobs.task("locked").enqueue());

  expect((await jobs.run()).deferred).toBe(1);
  expect(await job.read()).toMatchObject({
    value: {
      state: "blocked",
      reason: "credentials-locked",
      counts: { failure: 0 },
      timestamps: { eligible: runtime.now() + 30_000 },
    },
  });
  expect((await jobs.run()).started).toBe(0);
  await jobs.dispose();
});
