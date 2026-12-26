import { expect, test } from "vitest";
import { z } from "zod";

import type { MockRuntime } from "src/mock/types/MockRuntime";
import { accepted } from "src/mock/accepted";
import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { createShift } from "src/utils/Shift.fixture";
import { ShiftError } from "src/utils/ShiftError";
import { task } from "src/utils/task";

/** Moves the clock in small steps, because a pass over many jobs needs more turns than one step gives. */
const pass = async (runtime: MockRuntime, seconds: number) => {
  for (let step = 0; step < seconds * 10; step += 1) {
    await runtime.advance(100);
  }
};

const seed = async (options: { namespace: string; count: number }) => {
  const runtime = createMockRuntime();
  const queue = createMockQueue();

  const old = createShift({
    namespace: options.namespace,
    runtime,
    queue,
    tasks: { sync: task({ version: 1, input: z.number(), run: () => {} }) },
  });

  for (let index = 0; index < options.count; index += 1) {
    accepted(await old.task("sync").enqueue(index));
  }

  await old.dispose();

  return { runtime, queue };
};

test("migrations that never end leave time for the other jobs", async () => {
  const namespace = "endless-migrations";
  const { runtime, queue } = await seed({ namespace, count: 40 });
  let ran = 0;

  const jobs = createShift({
    namespace,
    runtime,
    queue,
    tasks: {
      sync: task({
        version: 2,
        input: z.number(),
        migrations: { 1: () => new Promise(() => {}) },
        run: () => {},
      }),
      healthy: task({
        run: () => {
          ran += 1;
        },
      }),
    },
  });

  accepted(await jobs.task("healthy").enqueue());

  const run = jobs.run();

  await pass(runtime, 20);
  await run;
  expect(ran).toBe(1);
  await jobs.dispose();
});

test("every job gets its turn although the first migrations never end", async () => {
  const namespace = "some-endless-migrations";
  const { runtime, queue } = await seed({ namespace, count: 30 });
  const ran: number[] = [];

  const jobs = createShift({
    namespace,
    runtime,
    queue,
    tasks: {
      sync: task({
        version: 2,
        input: z.number(),
        migrations: {
          1: ({ input }) => {
            const value = z.number().parse(input);

            if (value < 10) {
              return new Promise(() => {});
            }

            return { input: value, checkpoint: undefined };
          },
        },
        run: (value) => {
          ran.push(value);
        },
      }),
    },
  });

  await jobs.start();
  await pass(runtime, 60);
  expect(ran.sort((left, right) => left - right)).toEqual(
    Array.from({ length: 20 }, (_, index) => index + 10),
  );
  await jobs.dispose();
});

test("a second chance that never ends leaves time for the other jobs and comes to every quarantined job", async () => {
  const namespace = "endless-second-chance";
  const { runtime, queue } = await seed({ namespace, count: 30 });

  const broken = createShift({
    namespace,
    runtime,
    queue,
    tasks: { sync: task({ version: 2, input: z.number(), run: () => {} }) },
  });

  await broken.run();
  await broken.dispose();

  const ran: number[] = [];
  let healthy = 0;

  const jobs = createShift({
    namespace,
    runtime,
    queue,
    tasks: {
      sync: task({
        version: 3,
        input: z.number(),
        migrations: {
          1: ({ input }) => {
            const value = z.number().parse(input);

            if (value < 25) {
              return new Promise(() => {});
            }

            return { input: value, checkpoint: undefined };
          },
          2: ({ input }) => ({ input, checkpoint: undefined }),
        },
        run: (value) => {
          ran.push(value);
        },
      }),
      healthy: task({
        run: () => {
          healthy += 1;
        },
      }),
    },
  });

  accepted(await jobs.task("healthy").enqueue());

  const run = jobs.run();

  await pass(runtime, 20);
  await run;
  expect(healthy).toBe(1);

  await jobs.start();
  await pass(runtime, 60);
  expect(ran.sort((left, right) => left - right)).toEqual([25, 26, 27, 28, 29]);
  await jobs.dispose();
});

test("a second chance that the end of an opportunity cut off comes again", async () => {
  const namespace = "cut-off-second-chance";
  const { runtime, queue } = await seed({ namespace, count: 1 });

  const broken = createShift({
    namespace,
    runtime,
    queue,
    tasks: { sync: task({ version: 2, input: z.number(), run: () => {} }) },
  });

  await broken.run();
  await broken.dispose();

  let isStuck = true;
  let ran = 0;

  const jobs = createShift({
    namespace,
    runtime,
    queue,
    tasks: {
      sync: task({
        version: 2,
        input: z.number(),
        migrations: {
          1: ({ input }) => {
            if (isStuck) {
              return new Promise(() => {});
            }

            return { input, checkpoint: undefined };
          },
        },
        run: () => {
          ran += 1;
        },
      }),
    },
  });

  const controller = new AbortController();
  const first = jobs.run({ signal: controller.signal });

  await runtime.advance(500);
  controller.abort();
  await first;
  await runtime.flush();
  isStuck = false;
  await jobs.run();
  expect(ran).toBe(1);
  await jobs.dispose();
});

test("a migration that ran out of time once is tried again without a restart", async () => {
  const namespace = "slow-once";
  const { runtime, queue } = await seed({ namespace, count: 1 });
  let attempts = 0;
  let ran = 0;

  const jobs = createShift({
    namespace,
    runtime,
    queue,
    tasks: {
      sync: task({
        version: 2,
        input: z.number(),
        migrations: {
          1: ({ input }) => {
            attempts += 1;

            if (attempts === 1) {
              return new Promise(() => {});
            }

            return { input, checkpoint: undefined };
          },
        },
        run: () => {
          ran += 1;
        },
      }),
    },
  });

  await jobs.start();
  await pass(runtime, 10);
  expect(attempts).toBe(2);
  expect(ran).toBe(1);
  await jobs.dispose();
});

test("a storage failure while a migration is written leaves the job queued", async () => {
  const namespace = "migration-not-written";
  const { runtime, queue } = await seed({ namespace, count: 1 });
  let failures = 1;

  const jobs = createShift({
    namespace,
    runtime,
    queue: {
      ...queue,
      open: async (request) => {
        const session = await queue.open(request);
        const { migrateJob } = session;

        session.migrateJob = async (change) => {
          if (failures > 0) {
            failures -= 1;

            throw new ShiftError({ code: "QUEUE_IO", message: "Busy." });
          }

          return migrateJob(change);
        };

        return session;
      },
    },
    tasks: {
      sync: task({
        version: 2,
        input: z.number(),
        migrations: { 1: ({ input }) => ({ input, checkpoint: undefined }) },
        run: () => {},
      }),
    },
  });

  await jobs.run();
  expect(await jobs.query().read()).toMatchObject({
    value: { items: [{ state: "queued" }] },
  });

  await jobs.run();
  expect(await jobs.query().read()).toMatchObject({
    value: { items: [{ state: "succeeded" }] },
  });
  await jobs.dispose();
});
