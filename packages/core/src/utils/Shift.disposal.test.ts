import { expect, test } from "vitest";

import type { QueueSession } from "src/utils/QueueSession";
import { accepted } from "src/mock/accepted";
import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { createMockScheduler } from "src/mock/createMockScheduler";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

const createBarrier = () => {
  let markReached = () => {};

  let release = () => {};

  const reached = new Promise<void>((resolve) => {
    markReached = resolve;
  });

  const released = new Promise<void>((resolve) => {
    release = resolve;
  });

  return {
    reached,
    release,
    arrive: async () => {
      markReached();
      await released;
    },
  };
};

const withSession = (patch: (session: QueueSession) => void) => {
  const queue = createMockQueue();

  return {
    ...queue,
    open: async (options: Parameters<typeof queue.open>[0]) => {
      const session = await queue.open(options);

      patch(session);

      return session;
    },
  };
};

test("dispose racing an in-flight claim requeues the job instead of leaving it leased", async () => {
  const runtime = createMockRuntime();
  const barrier = createBarrier();

  const queue = withSession((session) => {
    const claim = session.claim;

    session.claim = async (request) => {
      const result = await claim(request);

      await barrier.arrive();

      return result;
    };
  });

  const tasks = { work: task({ run: () => {} }) };

  const jobs = createShift({
    namespace: "dispose-claim",
    runtime,
    queue,
    tasks,
  });

  const job = accepted(await jobs.task("work").enqueue());
  const run = jobs.run();

  await barrier.reached;

  // The claim transaction takes real time on a device; here it is 500ms of mock time.
  runtime.setTimer(barrier.release, 500);

  const disposed = jobs.dispose();

  await runtime.advance(600);
  await disposed;
  await run;
  await runtime.flush();

  const second = createShift({
    namespace: "dispose-claim",
    runtime,
    queue,
    tasks,
  });

  expect(await second.job(job.id).read()).toMatchObject({
    value: {
      state: "queued",
      counts: { interruption: 1, noProgress: 0 },
    },
  });
  await second.dispose();
});

test("dispose racing authorizeInvocation requeues the job instead of leaving it executing", async () => {
  const runtime = createMockRuntime();
  const barrier = createBarrier();

  const queue = withSession((session) => {
    const authorize = session.authorizeInvocation;

    session.authorizeInvocation = async (request) => {
      const result = await authorize(request);

      await barrier.arrive();

      return result;
    };
  });

  const tasks = { work: task({ run: () => {} }) };

  const jobs = createShift({
    namespace: "dispose-auth",
    runtime,
    queue,
    tasks,
  });

  const job = accepted(await jobs.task("work").enqueue());
  const run = jobs.run();

  await barrier.reached;
  runtime.setTimer(barrier.release, 500);

  const disposed = jobs.dispose();

  await runtime.advance(600);
  await disposed;
  await run;
  await runtime.flush();

  const second = createShift({
    namespace: "dispose-auth",
    runtime,
    queue,
    tasks,
  });

  expect(await second.job(job.id).read()).toMatchObject({
    value: { state: "queued", counts: { noProgress: 0 } },
  });

  // A cleanly interrupted job is eligible again one second later.
  await runtime.advance(1000);
  expect((await second.run()).started).toBe(1);
  await second.dispose();
});

test("a job left leased by a graceful dispose would cost a stall strike on the next launch", async () => {
  const runtime = createMockRuntime();
  const barrier = createBarrier();

  const queue = withSession((session) => {
    const authorize = session.authorizeInvocation;

    session.authorizeInvocation = async (request) => {
      const result = await authorize(request);

      await barrier.arrive();

      return result;
    };
  });

  const tasks = { work: task({ run: () => {} }) };

  const jobs = createShift({
    namespace: "dispose-strike",
    runtime,
    queue,
    tasks,
  });

  const job = accepted(await jobs.task("work").enqueue());
  const run = jobs.run();

  await barrier.reached;
  runtime.setTimer(barrier.release, 500);

  const disposed = jobs.dispose();

  await runtime.advance(600);
  await disposed;
  await run;
  await runtime.flush();

  const third = createShift({
    namespace: "dispose-strike",
    runtime,
    queue,
    tasks,
  });

  // Observed: the lease is live, so a fresh launch runs nothing for a minute...
  expect((await third.run()).started).toBe(0);
  await runtime.advance(60_000);
  // ...then recovers it as a stall (noProgress 1) although it was shut down gracefully,
  // and runs it one second later.
  await third.run();
  await runtime.advance(1000);
  await third.run();
  expect(await third.job(job.id).read()).toMatchObject({
    value: { state: "succeeded", counts: { noProgress: 0, interruption: 1 } },
  });
  await third.dispose();
});

test("a handler and a listener that dispose again get the promise of the first dispose, which waits for storage", async () => {
  const runtime = createMockRuntime();
  const again: Promise<void>[] = [];
  let isClosed = false;

  const queue = withSession((session) => {
    const { close } = session;

    session.close = async () => {
      await session.readRevision();
      await close();
      isClosed = true;
    };
  });

  const jobs = createShift({
    runtime,
    queue,
    tasks: {
      work: task({
        run: (_input, context) =>
          new Promise<void>((resolve) => {
            context.signal.addEventListener("abort", () => {
              again.push(jobs.dispose());
              resolve();
            });
          }),
      }),
    },
  });

  const job = accepted(await jobs.task("work").enqueue());

  job.subscribe(() => {
    if (job.get().status === "disposed") {
      again.push(jobs.dispose());
    }
  });
  await jobs.start();
  await runtime.flush();

  const disposed = jobs.dispose();

  expect(again).toEqual([disposed, disposed]);
  expect(again.every((promise) => promise === disposed)).toBe(true);
  await disposed;
  expect(isClosed).toBe(true);
});

test("a scheduler whose dispose throws keeps nothing else open, and each dispose hears of it", async () => {
  const scheduler = createMockScheduler();
  const failure = new Error("The native module is gone.");

  let closed = 0;

  const queue = withSession((session) => {
    const close = session.close;

    session.close = () => {
      closed += 1;

      return close();
    };
  });

  const jobs = createShift({
    namespace: "dispose-scheduler",
    runtime: createMockRuntime(),
    queue,
    scheduler: {
      ...scheduler,
      define: (options) => ({
        ...scheduler.define(options),
        dispose: () => {
          throw failure;
        },
      }),
    },
    tasks: { work: task({ run: () => {} }) },
  });

  jobs.background.define();

  const job = accepted(await jobs.task("work").enqueue());
  const disposed = jobs.dispose();

  await expect(disposed).rejects.toBe(failure);
  await expect(jobs.dispose()).rejects.toBe(failure);

  expect(closed).toBe(1);
  expect(job.get().status).toBe("disposed");
  expect(jobs.background.status.get().status).toBe("disposed");
});
