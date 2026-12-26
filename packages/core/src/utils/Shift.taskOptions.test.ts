import { expect, test } from "vitest";

import { accepted } from "src/mock/accepted";
import { PermanentJobError } from "src/utils/PermanentJobError";
import { RetryableJobError } from "src/utils/RetryableJobError";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

test("any error retries while retries are left, a permanent error always vetoes, and no retry policy means no retry", async () => {
  const jobs = createShift({
    namespace: "retry-defaults",
    limits: { concurrency: 4 },
    tasks: {
      flaky: task({
        retry: { maxRetries: 2 },
        run: () => {
          throw new RetryableJobError("Busy");
        },
      }),
      broken: task({
        retry: { maxRetries: 2 },
        run: () => {
          throw new Error("Broken");
        },
      }),
      vetoed: task({
        retry: { maxRetries: 2 },
        run: () => {
          throw new PermanentJobError("Rejected");
        },
      }),
      unprotected: task({
        run: () => {
          throw new Error("Broken");
        },
      }),
    },
  });

  const flaky = accepted(await jobs.task("flaky").enqueue());
  const broken = accepted(await jobs.task("broken").enqueue());
  const vetoed = accepted(await jobs.task("vetoed").enqueue());
  const unprotected = accepted(await jobs.task("unprotected").enqueue());

  await jobs.run();
  expect(await flaky.read()).toMatchObject({
    value: { state: "queued", counts: { failure: 1 } },
  });
  expect(await broken.read()).toMatchObject({
    value: { state: "queued", counts: { failure: 1 } },
  });
  expect(await vetoed.read()).toMatchObject({ value: { state: "failed" } });
  expect(await unprotected.read()).toMatchObject({
    value: { state: "failed" },
  });
  await jobs.dispose();
});

test("a task without a version is version 1", async () => {
  const jobs = createShift({
    namespace: "default-version",
    tasks: { work: task({ run: () => {} }) },
  });

  const job = accepted(await jobs.task("work").enqueue());

  expect(await job.read()).toMatchObject({
    value: { task: { id: "work", version: 1 } },
  });
  await jobs.dispose();
});
