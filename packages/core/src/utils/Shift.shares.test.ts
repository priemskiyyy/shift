import {
  assert,
  asyncProperty,
  constantFrom,
  option,
  record,
} from "fast-check";
import { expect, test } from "vitest";
import { z } from "zod";

import type { Priority } from "src/types/Priority";
import { accepted } from "src/mock/accepted";
import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

/** A step of the clock. Smaller than any work, so every handler starts and ends on time. */
const TICK = 1000;

/** Three runs count. Before each of them one may be cut short, and one more when the oldest job takes its turn. */
const RUNS_OF_AN_ENDLESS_JOB = 9;

/** Work done twice is the price of not knowing how long a job takes. */
const RUNS_OF_A_HEALTHY_JOB = 5;

const PRIORITIES: Priority[] = [-5, 0, 5];
const DRIVERS: Load["driver"][] = ["start", "run"];

type Load = {
  driver: "start" | "run";
  concurrency: number;
  /** A handler that gives up only when its signal aborts. */
  endless: Priority | null;
  /** Jobs that are there from the start. */
  backlog: { count: number; work: number };
  /** Jobs that keep coming. */
  steady: { work: number; every: number; priority: Priority } | null;
  time: number;
};

// A handler that never ends keeps its slot for as long as the process lives, so nobody else may get its namespace.
let plays = 0;

const play = async (load: Load) => {
  const runtime = createMockRuntime();
  const enqueued = new Map<string, number>();
  const ended = new Set<string>();
  const waits: number[] = [];
  const steadyWaits: number[] = [];
  const runs = new Map<string, number>();

  const jobs = createShift({
    namespace: `shares-${(plays += 1)}`,
    runtime,
    queue: createMockQueue(),
    limits: { concurrency: load.concurrency },
    tasks: {
      work: task({
        input: z.number(),
        run: (work, { job }) => {
          const count = (runs.get(job.id) ?? 0) + 1;

          runs.set(job.id, count);

          if (count === 1) {
            const wait = runtime.now() - (enqueued.get(job.id) ?? 0);

            waits.push(wait);

            if (work === load.steady?.work) {
              steadyWaits.push(wait);
            }
          }

          return new Promise<void>((resolve) => {
            runtime.setTimer(() => {
              ended.add(job.id);
              resolve();
            }, work);
          });
        },
      }),
      endless: task({
        run: (_input, { signal, job }) => {
          runs.set(job.id, (runs.get(job.id) ?? 0) + 1);

          return new Promise<void>((resolve) => {
            signal.addEventListener("abort", () => resolve());
          });
        },
      }),
    },
  });

  const enqueue = async (work: number, priority: Priority) => {
    const { id } = accepted(
      await jobs.task("work").enqueue(work, { priority }),
    );

    enqueued.set(id, runtime.now());
  };

  for (let index = 0; index < load.backlog.count; index += 1) {
    await enqueue(load.backlog.work, 0);
  }

  const endless =
    load.endless === null
      ? null
      : accepted(
          await jobs.task("endless").enqueue({ priority: load.endless }),
        );

  if (load.driver === "start") {
    await jobs.start();
  }

  let isRunning = false;

  for (let time = 0; time < load.time; time += TICK) {
    if (load.steady !== null && time % load.steady.every === 0) {
      await enqueue(load.steady.work, load.steady.priority);
    }

    if (load.driver === "run" && !isRunning) {
      isRunning = true;
      jobs.run().then(
        () => {
          isRunning = false;
        },
        (error: Error) => {
          throw error;
        },
      );
    }

    await runtime.advance(TICK);
  }

  const quarantined = await jobs.query({ states: ["quarantined"] }).read();

  if (quarantined.status !== "ready") {
    throw new Error("The mock queue did not answer.");
  }

  const endlessRuns = endless === null ? 0 : (runs.get(endless.id) ?? 0);

  if (endless !== null) {
    runs.delete(endless.id);
  }

  await jobs.dispose();

  return {
    quarantined: quarantined.value.items.map(({ id }) => id),
    waiting: enqueued.size - ended.size,
    endless: endless?.id ?? null,
    endlessRuns,
    healthyRuns: Math.max(0, ...runs.values()),
    longestWait: Math.max(0, ...waits),
    steadyWait: Math.max(0, ...steadyWaits),
  };
};

test.each(
  DRIVERS.flatMap((driver) =>
    [1, 2].flatMap((concurrency) =>
      PRIORITIES.flatMap((priority) => [
        { driver, concurrency, priority, work: 1000, every: 2000 },
        { driver, concurrency, priority, work: 3000, every: 4000 },
        { driver, concurrency, priority, work: 3000, every: 5000 },
        { driver, concurrency, priority, work: 5000, every: 8000 },
      ]),
    ),
  ),
)(
  "$driver(), $concurrency at once: $work ms of work every $every ms at priority $priority does not hide a handler that never ends",
  async ({ driver, concurrency, priority, work, every }) => {
    const played = await play({
      driver,
      concurrency,
      endless: 0,
      backlog: { count: 0, work: 0 },
      steady: { work, every, priority },
      time: 900_000,
    });

    expect(played.quarantined).toEqual([played.endless]);
    expect(played.endlessRuns).toBeLessThanOrEqual(6);
    expect(played.healthyRuns).toBeLessThanOrEqual(2);
    // What came last may still wait. Nothing else does.
    expect(played.waiting).toBeLessThanOrEqual(1);
    expect(played.longestWait).toBeLessThanOrEqual(100_000);
  },
);

test.each(
  DRIVERS.flatMap((driver) =>
    [1, 2].flatMap((concurrency) => [
      { driver, concurrency, count: 20, work: 10_000 },
      { driver, concurrency, count: 16, work: 15_000 },
      { driver, concurrency, count: 60, work: 12_000 },
      { driver, concurrency, count: 30, work: 17_000 },
      { driver, concurrency, count: 200, work: 7000 },
    ]),
  ),
)(
  "$driver(), $concurrency at once: a backlog of $count jobs of $work ms ends, and none is quarantined",
  async ({ driver, concurrency, count, work }) => {
    const played = await play({
      driver,
      concurrency,
      endless: null,
      backlog: { count, work },
      steady: null,
      time: count * 35_000,
    });

    expect(played).toMatchObject({ quarantined: [], waiting: 0 });
    expect(played.healthyRuns).toBeLessThanOrEqual(4);
  },
);

test("with any load an endless handler is found within its runs, and no healthy job is taken for one", async () => {
  await assert(
    asyncProperty(
      record({
        driver: constantFrom(...DRIVERS),
        concurrency: constantFrom(1, 2, 3),
        endless: constantFrom(...PRIORITIES),
        backlog: record({
          count: constantFrom(0, 5, 30),
          work: constantFrom(1000, 7000, 10_000, 12_000, 15_000, 17_000),
        }),
        steady: option(
          record({
            work: constantFrom(1000, 2000, 6000, 9000, 13_000, 17_000),
            every: constantFrom(1000, 3000, 5000, 8000, 14_000, 20_000),
            priority: constantFrom(...PRIORITIES),
          }),
        ),
      }),
      async (load) => {
        const played = await play({ ...load, time: 600_000 });
        const isFound = played.quarantined.length > 0;

        // More work than time may keep a job of low priority waiting. Then it has not had its runs yet.
        expect(played.quarantined).toEqual(isFound ? [played.endless] : []);
        expect(played.endlessRuns).toBeLessThanOrEqual(
          isFound ? RUNS_OF_AN_ENDLESS_JOB : RUNS_OF_AN_ENDLESS_JOB - 1,
        );
        expect(played.healthyRuns).toBeLessThanOrEqual(RUNS_OF_A_HEALTHY_JOB);
      },
    ),
    { seed: 0x51f7, numRuns: 60 },
  );
});

const EVERY_PLACE_OF_THE_EIGHTH_CLAIM = [0, 1, 2, 3, 4, 5, 6, 7];

/** A queue that made `claims` claims already, and passes that somebody runs one by one. */
const openPasses = async (claims: number, concurrency = 1) => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: `passes-${(plays += 1)}`,
    runtime,
    queue: createMockQueue(),
    limits: { concurrency },
    tasks: {
      work: task({
        input: z.number(),
        run: (work) =>
          new Promise<void>((resolve) => {
            runtime.setTimer(resolve, work);
          }),
      }),
    },
  });

  const enqueue = async (count: number, work: number, priority: Priority) => {
    for (let index = 0; index < count; index += 1) {
      accepted(await jobs.task("work").enqueue(work, { priority }));
    }
  };

  const enqueueOne = async (work: number, priority: Priority) =>
    accepted(await jobs.task("work").enqueue(work, { priority }));

  const move = async (duration: number) => {
    for (let time = 0; time < duration; time += TICK) {
      await runtime.advance(TICK);
    }
  };

  const pass = async (duration = 40_000) => {
    const run = jobs.run();

    await move(duration);
    await run;
  };

  await enqueue(claims, 0, 0);
  await pass();

  return { jobs, enqueue, enqueueOne, move, pass };
};

test.each(EVERY_PLACE_OF_THE_EIGHTH_CLAIM)(
  "the oldest job gets its claim although shortened jobs come first, %i claims in",
  async (claims) => {
    const { jobs, enqueue, enqueueOne, pass } = await openPasses(claims);

    await enqueue(6, 2000, 5);
    await enqueue(1, 18_000, 4);
    await pass();
    await pass();

    const oldest = await enqueueOne(1, -5);

    // Six short jobs and the beginning of a long one, then the long one alone: eight claims, so each eighth one falls on the same place.
    for (let round = 0; round < 5; round += 1) {
      await enqueue(6, 2000, 5);
      await enqueue(1, 18_000, 4);
      await pass();
      await pass();
    }

    expect(await oldest.read()).toMatchObject({
      value: { state: "succeeded" },
    });
    await jobs.dispose();
  },
);

test.each(EVERY_PLACE_OF_THE_EIGHTH_CLAIM)(
  "a shortened job lets the oldest one go first once and not again, %i claims in",
  async (claims) => {
    const { jobs, enqueue, enqueueOne, pass } = await openPasses(claims);

    // Older ones, so the oldest is never the long one.
    await enqueue(20, 1, -5);

    const long = await enqueueOne(18_000, 4);

    await enqueue(5, 2000, 5);
    await enqueue(1, 4000, 5);
    await pass();

    // With the two that the turn of the oldest lets in, six are eight claims. So each eighth one falls on the same place, and they leave no time for another.
    for (let round = 0; round < 3; round += 1) {
      await enqueue(6, 3000, 5);
      await pass();
    }

    expect(await long.read()).toMatchObject({ value: { state: "succeeded" } });
    await jobs.dispose();
  },
);

test("a job that was cut short begins in the slot of another one that ended early", async () => {
  const { jobs, enqueue, enqueueOne, move, pass } = await openPasses(0, 2);

  await enqueue(2, 4000, 5);

  // Cut short at nineteen seconds, and it holds its slot into the next opportunity.
  const first = await enqueueOne(17_000, 0);

  await pass(20_000);
  await enqueue(1, 15_000, 5);
  await enqueue(1, 5000, 0);

  const third = await enqueueOne(5000, 0);

  await pass(20_000);
  await move(10_000);

  const run = jobs.run();

  // Three wait for two slots now, and the second one needs five seconds.
  await move(12_000);
  expect(await third.read()).toMatchObject({
    value: { state: "succeeded", counts: { execution: 2 } },
  });
  await move(10_000);
  await run;
  expect(await first.read()).toMatchObject({ value: { state: "succeeded" } });
  await jobs.dispose();
});

test.each(
  DRIVERS.flatMap((driver) =>
    [1, 2].flatMap((concurrency) =>
      [7000, 10_000, 12_000, 15_000].map((work) => ({
        driver,
        concurrency,
        work,
      })),
    ),
  ),
)(
  "$driver(), $concurrency at once: an urgent job does not wait for a backlog of $work ms jobs that come back",
  async ({ driver, concurrency, work }) => {
    const played = await play({
      driver,
      concurrency,
      endless: null,
      backlog: { count: 40, work },
      steady: { work: 1000, every: 10_000, priority: 5 },
      time: 600_000,
    });

    // These handlers ignore their signal, so one of them can also hold the slot into the next opportunity.
    expect(played.steadyWait).toBeLessThanOrEqual(80_000);
    expect(played.quarantined).toEqual([]);
  },
);

test("a job that is cut short again keeps its turn", async () => {
  const played = await play({
    driver: "start",
    concurrency: 3,
    endless: 5,
    backlog: { count: 30, work: 10000 },
    steady: { work: 17000, every: 8000, priority: 5 },
    time: 900000,
  });

  expect(played.healthyRuns).toBeLessThanOrEqual(4);
});

test("a job that something moved far away does not hold up the others", async () => {
  const runtime = createMockRuntime({ now: 10_000_000 });
  let setBack = 0;
  let isDone = false;

  const jobs = createShift({
    namespace: "moved",
    runtime: { ...runtime, now: () => runtime.now() - setBack },
    queue: createMockQueue(),
    tasks: {
      work: task({
        input: z.number(),
        run: (work) =>
          new Promise<void>((resolve) => {
            runtime.setTimer(resolve, work);
          }),
      }),
      other: task({
        run: () => {
          isDone = true;
        },
      }),
    },
  });

  const pass = async () => {
    const run = jobs.run();

    for (let time = 0; time < 40_000; time += TICK) {
      await runtime.advance(TICK);
    }

    await run;
  };

  accepted(await jobs.task("work").enqueue(10_000));

  const cut = accepted(await jobs.task("work").enqueue(10_000));

  await pass();
  expect(await cut.read()).toMatchObject({
    value: { state: "queued", counts: { execution: 1 } },
  });

  // Somebody set the clock, so the second that this job waits is an hour away.
  setBack = 3_600_000;
  accepted(await jobs.task("other").enqueue());
  await pass();
  expect(isDone).toBe(true);
  await jobs.dispose();
});

test("an opportunity ends at once when old runs hold every slot", async () => {
  const runtime = createMockRuntime();
  let yields = 0;

  const jobs = createShift({
    namespace: "held",
    runtime: {
      ...runtime,
      yieldToHost: () => {
        yields += 1;

        return runtime.yieldToHost();
      },
    },
    queue: createMockQueue(),
    tasks: {
      endless: task({ run: () => new Promise<void>(() => {}) }),
    },
  });

  for (let index = 0; index < 50; index += 1) {
    accepted(await jobs.task("endless").enqueue());
  }

  const first = jobs.run();

  for (let time = 0; time < 21_000; time += TICK) {
    await runtime.advance(TICK);
  }

  await first;
  yields = 0;
  expect(await jobs.run()).toMatchObject({ started: 0, remaining: 50 });
  // It would read every one of them for nothing.
  expect(yields).toBeLessThan(5);
  await jobs.dispose();
});

test("a job that began after another one, however short, is not stalled when it runs out of time", async () => {
  const { jobs, enqueue, enqueueOne, pass } = await openPasses(0);

  await enqueue(2, 1000, 5);

  const long = await enqueueOne(18_000, 0);

  await pass();
  expect(await long.read()).toMatchObject({
    value: { state: "queued", counts: { execution: 1, noProgress: 0 } },
  });
  await pass();
  expect(await long.read()).toMatchObject({ value: { state: "succeeded" } });
  await jobs.dispose();
});

test("a job that began late because others were slow to prepare is not stalled when it runs out of time", async () => {
  const runtime = createMockRuntime();
  let isSlow = false;

  const input = z.number().refine(async () => {
    if (isSlow) {
      await new Promise<void>((resolve) => {
        runtime.setTimer(resolve, 4000);
      });
    }

    return false;
  });

  const queue = createMockQueue();

  const old = createShift({
    namespace: "late",
    runtime,
    queue,
    tasks: { broken: task({ input: z.number(), run: () => {} }) },
  });

  accepted(await old.task("broken").enqueue(1, { priority: 5 }));
  await old.dispose();
  isSlow = true;

  const jobs = createShift({
    namespace: "late",
    runtime,
    queue,
    tasks: {
      broken: task({ input, run: () => {} }),
      endless: task({ run: () => new Promise<void>(() => {}) }),
    },
  });

  const endless = accepted(await jobs.task("endless").enqueue());
  const run = jobs.run();

  for (let time = 0; time < 20_000; time += TICK) {
    await runtime.advance(TICK);
  }

  expect(await run).toMatchObject({ quarantined: 1, interrupted: 1 });
  expect(await endless.read()).toMatchObject({
    value: { counts: { execution: 1, noProgress: 0 } },
  });
  await jobs.dispose();
});

test("a handler that never ends is stalled although old jobs got their second chance for seconds before it", async () => {
  const runtime = createMockRuntime();
  const queue = createMockQueue();

  const open = (migrate: () => Promise<never>) =>
    createShift({
      namespace: "revived-first",
      runtime,
      queue,
      tasks: {
        old: task({
          version: 2,
          input: z.number(),
          migrations: { 1: migrate },
          run: () => {},
        }),
        endless: task({ run: () => new Promise<void>(() => {}) }),
      },
    });

  const first = createShift({
    namespace: "revived-first",
    runtime,
    queue,
    tasks: { old: task({ version: 1, input: z.number(), run: () => {} }) },
  });

  for (let index = 0; index < 3; index += 1) {
    accepted(await first.task("old").enqueue(index));
  }

  await first.dispose();

  const broken = open(() => Promise.reject(new Error("broken")));

  await Promise.all([broken.run(), runtime.advance(1000)]);
  await broken.dispose();

  // An application that lives for one opportunity at a time remembers nothing, so this run has to count.
  const jobs = open(() => new Promise(() => {}));
  const endless = accepted(await jobs.task("endless").enqueue());
  const run = jobs.run();

  for (let time = 0; time < 21_000; time += TICK) {
    await runtime.advance(TICK);
  }

  await run;
  expect(await endless.read()).toMatchObject({
    value: { counts: { execution: 1, noProgress: 1 } },
  });
  await jobs.dispose();
});

test("a job whose last run still holds a slot is not started again in the middle of an opportunity", async () => {
  const { jobs, enqueue, enqueueOne, pass } = await openPasses(0, 2);

  await enqueue(1, 18_000, 5);
  await enqueue(1, 10_000, 5);

  // It begins after ten seconds, is cut short at nineteen and holds its slot until twenty-five.
  const long = await enqueueOne(15_000, 0);

  await pass(20_000);
  await enqueue(1, 7000, 0);
  await pass(20_000);
  await pass(20_000);

  expect(await long.read()).toMatchObject({
    value: { state: "succeeded", counts: { execution: 2 } },
  });
  await jobs.dispose();
});
