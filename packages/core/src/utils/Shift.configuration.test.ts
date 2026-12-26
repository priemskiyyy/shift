import { expect, test } from "vitest";
import { z } from "zod";

import { accepted } from "src/mock/accepted";
import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { PermanentJobError } from "src/utils/PermanentJobError";
import { createShift } from "src/utils/Shift.fixture";
import { ShiftError } from "src/utils/ShiftError";
import { task } from "src/utils/task";

const tasks = { work: task({ run: () => {} }) };

test("reopening a namespace with different limits adopts them instead of locking the queue", async () => {
  const queue = createMockQueue();
  const runtime = createMockRuntime();

  const first = createShift({
    namespace: "limits",
    runtime,
    queue,
    tasks,
    limits: { capacity: 1 },
  });

  accepted(await first.task("work").enqueue());
  expect(await first.task("work").enqueue()).toMatchObject({
    status: "rejected",
    error: { code: "CAPACITY" },
  });
  await first.dispose();

  const second = createShift({
    namespace: "limits",
    runtime,
    queue,
    tasks,
    limits: { capacity: 3 },
  });

  expect(await second.task("work").enqueue()).toMatchObject({
    status: "accepted",
  });
  await second.dispose();
});

test("reopening a namespace that required installation binding without it is refused", async () => {
  const queue = createMockQueue();
  const runtime = createMockRuntime();

  const first = createShift({
    namespace: "binding-change",
    runtime,
    queue,
    tasks,
    installation: { identity: null },
  });

  await first.ready();
  await first.dispose();

  const second = createShift({
    namespace: "binding-change",
    runtime,
    queue,
    tasks,
  });

  expect(await second.task("work").enqueue()).toMatchObject({
    status: "rejected",
    error: { code: "INVALID_CONFIGURATION" },
  });
  await second.dispose();
});

test("a storage failure that is not a ShiftError is reported as QUEUE_IO with its cause", async () => {
  const memory = createMockQueue();

  const jobs = createShift({
    namespace: "open-failure",
    queue: {
      ...memory,
      open: async () => {
        throw new Error("The disk exploded.");
      },
    },
    tasks,
  });

  const answer = await jobs.task("work").enqueue();

  expect(answer).toMatchObject({
    status: "rejected",
    error: { code: "QUEUE_IO" },
  });
  await expect(jobs.ready()).rejects.toBeInstanceOf(ShiftError);
  await jobs.dispose();
});

test("running after disposal rejects instead of throwing synchronously", async () => {
  const jobs = createShift({
    namespace: "run-after-dispose",
    tasks,
  });

  await jobs.dispose();
  await expect(jobs.run()).rejects.toMatchObject({ code: "DISPOSED" });
  await expect(jobs.run({ budget: { seconds: 1 } })).rejects.toMatchObject({
    code: "DISPOSED",
  });
});

test("a task that needs network evidence cannot be registered without a network provider", () => {
  expect(() =>
    createShift({
      namespace: "network-required",
      tasks: {
        sync: task({ constraints: { network: "online" }, run: () => {} }),
      },
    }),
  ).toThrowError(expect.objectContaining({ code: "INVALID_CONFIGURATION" }));
});

test("a checkpoint that fails its schema quarantines the job and leaves a diagnostic", async () => {
  const jobs = createShift({
    namespace: "bad-checkpoint",
    tasks: {
      work: task({
        checkpoint: z.object({ page: z.number() }),
        run: async (_input, context) => {
          // @ts-expect-error the checkpoint schema rejects text at the type level and at runtime.
          await context.saveCheckpoint({ page: "one" }).catch(() => {});
        },
      }),
    },
  });

  const job = accepted(await jobs.task("work").enqueue());

  await jobs.run();
  expect(await job.read()).toMatchObject({
    value: { state: "quarantined", error: { code: "INVALID_CHECKPOINT" } },
  });
  expect(jobs.diagnostics.get()).toContainEqual(
    expect.objectContaining({ code: "INVALID_CHECKPOINT" }),
  );
  await jobs.dispose();
});

test("a retention window prunes the payload of old settled jobs when the Shift starts", async () => {
  const queue = createMockQueue();
  const runtime = createMockRuntime();
  const input = z.object({ secret: z.string() });
  const work = task({ input, run: () => {} });

  const first = createShift({
    namespace: "retention",
    runtime,
    queue,
    tasks: { work },
  });

  const old = accepted(await first.task("work").enqueue({ secret: "old" }));

  await first.run();
  await runtime.advance(2 * 60 * 60 * 1000);

  const recent = accepted(
    await first.task("work").enqueue({ secret: "recent" }),
  );

  await first.run();
  await first.dispose();

  const second = createShift({
    namespace: "retention",
    runtime,
    queue,
    tasks: { work },
    retention: { payload: { hours: 1 } },
  });

  await second.start();
  await runtime.flush();
  expect(await second.job(old.id).read()).toMatchObject({
    value: { payload: "pruned", state: "succeeded", input: null },
  });
  expect(await second.job(recent.id).read()).toMatchObject({
    value: { payload: "available", input: { secret: "recent" } },
  });
  await second.dispose();
});

test("a pruned job still reports how it failed", async () => {
  const queue = createMockQueue();
  const runtime = createMockRuntime();

  const work = task({
    run: () => {
      throw new PermanentJobError("refused");
    },
  });

  const first = createShift({
    namespace: "pruned-failure",
    runtime,
    queue,
    tasks: { work },
  });

  const failed = accepted(await first.task("work").enqueue());

  await first.run();
  await runtime.advance(2 * 60 * 60 * 1000);
  await first.dispose();

  const second = createShift({
    namespace: "pruned-failure",
    runtime,
    queue,
    tasks: { work },
    retention: { payload: { hours: 1 } },
  });

  await second.start();
  await runtime.flush();
  expect(await second.job(failed.id).read()).toMatchObject({
    value: {
      payload: "pruned",
      state: "failed",
      error: { code: "TASK_FAILED", category: "application" },
    },
  });
  await second.dispose();
});

test("a retention window must be a positive duration", () => {
  expect(() =>
    createShift({
      namespace: "retention-invalid",
      tasks,
      retention: { payload: { seconds: 0 } },
    }),
  ).toThrowError(expect.objectContaining({ code: "INVALID_CONFIGURATION" }));
});
