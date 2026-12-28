import { expect, test } from "vitest";
import { z } from "zod";

import { createLossyQueue } from "src/laws/createLossyQueue.fixture";
import { accepted } from "src/mock/accepted";
import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

test("a revoked owner's queued job is cancelled by the next opportunity even after its task version changed", async () => {
  const runtime = createMockRuntime();
  const queue = createMockQueue();

  const old = createShift({
    namespace: "revoked-upgrade",
    runtime,
    queue,
    tasks: {
      work: task({ version: 1, owned: true, input: z.number(), run: () => {} }),
    },
  });

  const owner = await old.owners.activate({
    key: ["account"],
    generation: "g1",
  });

  const job = accepted(await old.task("work").enqueue(1, { owner }));

  await old.dispose();

  const current = createShift({
    namespace: "revoked-upgrade",
    runtime,
    queue,
    tasks: {
      work: task({
        version: 2,
        owned: true,
        input: z.number(),
        migrations: { 1: ({ input }) => ({ input, checkpoint: undefined }) },
        run: () => {},
      }),
    },
  });

  await current.owners.get({ key: ["account"], generation: "g1" }).revoke();

  const report = await current.run();

  expect(report.remaining).toBe(0);
  expect(await current.job(job.id).read()).toMatchObject({
    status: "ready",
    value: { state: "cancelled" },
  });
  await current.dispose();
});

test("a handler hears that its person signed out, also when the answer was lost and another commit was told first", async () => {
  const runtime = createMockRuntime();
  const storage = createLossyQueue();
  const signals: AbortSignal[] = [];

  const jobs = createShift({
    runtime,
    queue: storage.queue,
    tasks: {
      own: task({
        owned: true,
        run: (_input, context) => {
          signals.push(context.signal);

          return new Promise<void>(() => {});
        },
      }),
      work: task({ run: () => {} }),
    },
  });

  const owner = await jobs.owners.activate({ key: ["ada"], generation: "one" });

  await jobs.task("own").enqueue({ owner });
  await jobs.start();
  await runtime.flush();
  expect(signals.map(({ aborted }) => aborted)).toEqual([false]);

  storage.loseNext();

  const revoked = owner.revoke();
  const queued = jobs.task("work").enqueue();

  await expect(revoked).rejects.toMatchObject({ code: "SUBMISSION_UNKNOWN" });
  accepted(await queued);
  await runtime.flush();

  expect(signals.map(({ aborted }) => aborted)).toEqual([true]);
  await jobs.dispose();
});
