import { expect, test } from "vitest";

import { accepted } from "src/mock/accepted";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { RetryableJobError } from "src/utils/RetryableJobError";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

test("retries back off exponentially from the initial delay up to the cap", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "backoff",
    runtime,
    tasks: {
      flaky: task({
        version: 1,
        retry: {
          maxRetries: 5,
          backoff: {
            initial: { seconds: 1 },
            max: { seconds: 5 },
            jitter: "none",
          },
        },
        run: () => {
          throw new Error("unavailable");
        },
      }),
    },
  });

  const job = accepted(await jobs.task("flaky").enqueue());

  // Each failure waits twice as long as the last: 1, 2, 4 and then the 5 second cap.
  for (const delay of [1000, 2000, 4000, 5000]) {
    const failedAt = runtime.now();

    await jobs.run();
    expect(await job.read()).toMatchObject({
      value: {
        state: "queued",
        timestamps: { eligible: failedAt + delay },
      },
    });
    await runtime.advance(delay);
  }

  await jobs.dispose();
});

test("full jitter scales the backoff by the runtime's randomness and never waits less than a second", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "jitter",
    runtime,
    tasks: {
      flaky: task({
        version: 1,
        retry: {
          maxRetries: 5,
          backoff: {
            initial: { seconds: 4 },
            max: { seconds: 4 },
            jitter: "full",
          },
        },
        run: () => {
          throw new Error("unavailable");
        },
      }),
    },
  });

  const job = accepted(await jobs.task("flaky").enqueue());

  // The first failure draws 0 of 4 seconds, which the one second floor raises.
  for (const [random, delay] of [
    [0, 1000],
    [0.99, 3960],
    [0.5, 2000],
  ]) {
    runtime.random = () => random ?? 0;

    const failedAt = runtime.now();

    await jobs.run();
    expect(await job.read()).toMatchObject({
      value: { timestamps: { eligible: failedAt + (delay ?? 0) } },
    });
    await runtime.advance(delay ?? 0);
  }

  await jobs.dispose();
});

test("a retry-after longer than the backoff wins, and a shorter one never undercuts it", async () => {
  const runtime = createMockRuntime();
  let retryAfter = { seconds: 30 };

  const jobs = createShift({
    namespace: "retry-after-wins",
    runtime,
    tasks: {
      limited: task({
        version: 1,
        retry: {
          maxRetries: 5,
          backoff: {
            initial: { seconds: 1 },
            max: { seconds: 1 },
            jitter: "none",
          },
        },
        run: () => {
          throw new RetryableJobError("slow down", retryAfter);
        },
      }),
    },
  });

  const job = accepted(await jobs.task("limited").enqueue());
  const longAt = runtime.now();

  await jobs.run();
  expect(await job.read()).toMatchObject({
    value: { timestamps: { eligible: longAt + 30_000 } },
  });
  await runtime.advance(30_000);
  retryAfter = { seconds: 0 };

  const shortAt = runtime.now();

  await jobs.run();
  expect(await job.read()).toMatchObject({
    value: { timestamps: { eligible: shortAt + 1000 } },
  });
  await jobs.dispose();
});

test("a retry hint that is not a valid duration is ignored and the retry budget still applies", async () => {
  const runtime = createMockRuntime();
  let runs = 0;

  const jobs = createShift({
    namespace: "bad-retry-after",
    runtime,
    tasks: {
      flaky: task({
        retry: {
          maxRetries: 2,
          backoff: {
            initial: { seconds: 1 },
            max: { seconds: 1 },
            jitter: "none",
          },
        },
        run: () => {
          runs += 1;

          // A missing Retry-After header parsed with Number() is NaN.
          throw new RetryableJobError("busy", { seconds: Number.NaN });
        },
      }),
    },
  });

  const job = accepted(await jobs.task("flaky").enqueue());

  for (let round = 0; round < 8; round += 1) {
    await jobs.run();
    await runtime.advance(2000);
  }

  expect(runs).toBe(3);
  expect(await job.read()).toMatchObject({
    value: { state: "failed", counts: { failure: 3, interruption: 0 } },
  });
  await jobs.dispose();
});

test("an extreme delay parks the job instead of overflowing its counters", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "extreme-delay",
    runtime,
    tasks: {
      later: task({
        retry: { maxRetries: 1 },
        run: (_input, context) =>
          context.yield({ delay: { milliseconds: Number.MAX_SAFE_INTEGER } }),
      }),
      retried: task({
        retry: { maxRetries: 1 },
        run: () => {
          throw new RetryableJobError("later", {
            milliseconds: Number.MAX_SAFE_INTEGER,
          });
        },
      }),
    },
  });

  const later = accepted(await jobs.task("later").enqueue());
  const retried = accepted(await jobs.task("retried").enqueue());

  for (let round = 0; round < 4; round += 1) {
    await jobs.run();
    await runtime.advance(61_000);
  }

  expect(await later.read()).toMatchObject({
    value: {
      state: "queued",
      timestamps: { eligible: Number.MAX_SAFE_INTEGER },
    },
  });
  expect(await retried.read()).toMatchObject({
    value: {
      state: "queued",
      reason: "retry",
      counts: { failure: 1, interruption: 0 },
      timestamps: { eligible: Number.MAX_SAFE_INTEGER },
    },
  });
  await jobs.dispose();
});
