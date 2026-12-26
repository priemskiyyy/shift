import { expect, test } from "vitest";
import { z } from "zod";

import { accepted } from "src/mock/accepted";
import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { createMockScheduler } from "src/mock/createMockScheduler";
import { RetryableJobError } from "src/utils/RetryableJobError";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

test("already-issued unawaited checkpoint delays terminal success", async () => {
  const runtime = createMockRuntime();

  let release = () => {};

  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });

  const checkpoint = z.number().transform(async (value) => {
    await gate;

    return value;
  });

  const jobs = createShift({
    namespace: "unawaited",
    runtime,
    tasks: {
      save: task({
        version: 1,
        checkpoint,
        run: (_input, context) => {
          context.saveCheckpoint(5).catch(() => {});
        },
      }),
    },
  });

  const job = accepted(await jobs.task("save").enqueue());
  const run = jobs.run();

  await runtime.flush();

  // Reading a running view has no checkpoint to hydrate yet.
  const running = await job.read();

  expect(running).toMatchObject({ value: { state: "running" } });
  expect(running).not.toHaveProperty("value.lease");
  release();
  await run;
  expect(await job.read()).toMatchObject({
    value: { state: "succeeded", checkpoint: 5 },
  });
  await jobs.dispose();
});

test("a soft timeout aborts the handler once and fails a job with no retries left", async () => {
  const runtime = createMockRuntime();
  let aborted = 0;

  const jobs = createShift({
    namespace: "timeout",
    runtime,
    tasks: {
      timed: task({
        version: 1,
        timeout: { seconds: 1 },
        run: (_input, context) =>
          new Promise<void>((resolve) => {
            context.signal.addEventListener("abort", () => {
              aborted += 1;
              resolve();
            });
          }),
      }),
    },
  });

  const job = accepted(await jobs.task("timed").enqueue());
  const run = jobs.run();

  await runtime.advance(1001);
  await run;
  expect(aborted).toBe(1);
  expect(await job.read()).toMatchObject({
    value: {
      state: "failed",
      error: { code: "TASK_TIMEOUT", category: "application" },
      counts: { execution: 1, failure: 1 },
    },
  });
  await jobs.dispose();
});

test("a soft timeout counts as a failure that is retried while retries are left", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "timeout-retry",
    runtime,
    tasks: {
      timed: task({
        version: 1,
        timeout: { seconds: 1 },
        retry: { maxRetries: 1 },
        run: (_input, context) =>
          new Promise<void>((resolve) => {
            context.signal.addEventListener("abort", () => resolve());
          }),
      }),
    },
  });

  const job = accepted(await jobs.task("timed").enqueue());
  const run = jobs.run();

  await runtime.advance(1001);
  await run;
  expect(await job.read()).toMatchObject({
    value: { state: "queued", reason: "retry", counts: { failure: 1 } },
  });
  await jobs.dispose();
});

test("retry-after beyond the start deadline expires without a new invocation", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "retry-after",
    runtime,
    tasks: {
      work: task({
        version: 1,
        retry: { maxRetries: 4 },
        run: () => {
          throw new RetryableJobError("later", { hours: 1 });
        },
      }),
    },
  });

  const job = accepted(
    await jobs
      .task("work")
      .enqueue({ timing: { expires: { at: runtime.now() + 5000 } } }),
  );

  await jobs.run();
  expect(await job.read()).toMatchObject({
    value: { state: "expired", counts: { execution: 1, failure: 1 } },
  });
  await jobs.dispose();
});

test("output contracts distinguish ordinary objects, continuations and invalid output", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "output",
    runtime,
    tasks: {
      object: task({
        version: 1,
        output: z.object({ status: z.literal("yielded") }),
        run: () => ({ status: "yielded" }),
      }),
      invalid: task({
        version: 1,
        output: z.number().positive(),
        retry: { maxRetries: 4 },
        run: () => -1,
      }),
    },
  });

  const object = accepted(await jobs.task("object").enqueue());
  const invalid = accepted(await jobs.task("invalid").enqueue());

  await jobs.run();
  expect(await object.read()).toMatchObject({
    value: { state: "succeeded", output: { status: "yielded" } },
  });
  expect(await invalid.read()).toMatchObject({
    value: {
      state: "quarantined",
      effect: { outcome: "unknown" },
      counts: { failure: 0 },
    },
  });
  await jobs.dispose();
});

test("preflight and initial AppState uncertainty fail closed without invoking handlers", async () => {
  const runtime = createMockRuntime();
  let available = false;
  let calls = 0;

  const jobs = createShift({
    namespace: "network",
    runtime,
    network: {
      read: async () => ({ online: available, unmetered: "unknown" }),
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
  runtime.setAppState("unknown");
  expect((await jobs.run()).started).toBe(0);
  runtime.setAppState("active");
  expect((await jobs.run()).started).toBe(0);
  available = true;
  await jobs.start();
  await runtime.flush();
  expect(calls).toBe(1);
  await jobs.stop();
  await jobs.dispose();
  expect(runtime.pendingTimers()).toBe(0);
});

test("registry properties cannot reach Object.prototype and handles remain task-scoped", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "registry",
    runtime,
    tasks: {
      constructor: task({ version: 1, run: () => {} }),
      ["__proto__"]: task({ version: 1, run: () => {} }),
    },
  });

  const job = accepted(await jobs.task("constructor").enqueue());

  expect(await jobs.task("__proto__").job(job.id).read()).toMatchObject({
    status: "error",
    error: { code: "TASK_MISMATCH" },
  });
  expect((await jobs.run()).succeeded).toBe(1);
  expect(await jobs.job(job.id).explain()).toMatchObject({
    status: "ready",
    job: { state: "succeeded" },
  });
  await jobs.dispose();
  expect(await jobs.task("constructor").enqueue()).toMatchObject({
    status: "rejected",
    error: { code: "DISPOSED" },
  });
});

test("backpressure preserves accepted work and compatible duplicate requests still recover", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "capacity",
    runtime,
    limits: { capacity: 1 },
    tasks: { work: task({ version: 1, run: () => {} }) },
  });

  const job = accepted(
    await jobs.task("work").enqueue({ request: { id: "same" } }),
  );

  expect(await jobs.task("work").enqueue()).toMatchObject({
    status: "rejected",
    error: { code: "CAPACITY" },
  });
  expect(
    accepted(await jobs.task("work").enqueue({ request: { id: "same" } })).id,
  ).toBe(job.id);
  await jobs.dispose();
});

test("durable installation metadata alone never authorizes a new runtime", async () => {
  const queue = createMockQueue();
  const runtime = createMockRuntime();
  const tasks = { work: task({ version: 1, run: () => {} }) };

  const first = createShift({
    namespace: "binding",
    runtime,
    queue,
    tasks,
    installation: { identity: null },
  });

  accepted(await first.task("work").enqueue());
  expect((await first.run()).started).toBe(0);
  await first.installation.verify({ identity: "independent-proof" });
  await first.dispose();

  const second = createShift({
    namespace: "binding",
    runtime,
    queue,
    tasks,
    installation: { identity: null },
  });

  expect((await second.run()).started).toBe(0);
  await expect(
    second.installation.verify({ identity: "other-installation" }),
  ).rejects.toMatchObject({ code: "INVALID_CONFIGURATION" });
  await second.installation.verify({ identity: "independent-proof" });
  expect((await second.run()).succeeded).toBe(1);
  await second.dispose();
});

test("accepted work survives native registration unavailability", async () => {
  const scheduler = createMockScheduler();
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "unavailable",
    runtime,
    scheduler,
    tasks: { work: task({ version: 1, run: () => {} }) },
  });

  jobs.background.define();
  scheduler.controls.availability("restricted");

  const job = accepted(await jobs.task("work").enqueue());

  expect(await jobs.background.enable()).toMatchObject({
    desired: { enabled: true },
    observed: { availability: "restricted", registered: false },
  });
  expect(await job.read()).toMatchObject({ value: { state: "queued" } });
  expect((await jobs.run()).succeeded).toBe(1);
  await jobs.dispose();
});
