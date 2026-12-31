import { runInNewContext } from "node:vm";
import { expect, test } from "vitest";
import { z } from "zod";

import type { QueueSession } from "src/utils/QueueSession";
import { accepted } from "src/mock/accepted";
import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { createSubmission } from "src/testing/createSubmission";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

type Barrier = { reached: Promise<void>; release: () => void };

const createBarrier = (): Barrier & { arrive: () => Promise<void> } => {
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

test("a migration that exceeds its budget leaves the job queued instead of quarantining it", async () => {
  const runtime = createMockRuntime();
  const queue = createMockQueue();

  const old = createShift({
    namespace: "slow-migration",
    runtime,
    queue,
    tasks: { sync: task({ version: 1, input: z.number(), run: () => {} }) },
  });

  const handle = accepted(await old.task("sync").enqueue(1));

  await old.dispose();

  const current = createShift({
    namespace: "slow-migration",
    runtime,
    queue,
    tasks: {
      sync: task({
        version: 2,
        input: z.number(),
        migrations: { 1: () => new Promise(() => {}) },
        run: () => {},
      }),
    },
  });

  const run = current.run();

  await runtime.advance(1001);
  await run;
  expect(await current.task("sync").job(handle.id).read()).toMatchObject({
    value: { state: "queued" },
  });
  await current.dispose();
});

test("disposal racing a job start does not leave the namespace execution lane reserved", async () => {
  const runtime = createMockRuntime();
  const barrier = createBarrier();
  let calls = 0;

  const queue = withSession((session) => {
    const authorize = session.authorizeInvocation;

    session.authorizeInvocation = async (request) => {
      const result = await authorize(request);

      await barrier.arrive();

      return result;
    };
  });

  const tasks = {
    work: task({
      version: 1,
      run: () => {
        calls += 1;
      },
    }),
  };

  const first = createShift({ namespace: "lane", runtime, queue, tasks });

  accepted(await first.task("work").enqueue());

  const run = first.run();

  await barrier.reached;

  const disposed = first.dispose();

  // A step that never returns is released only by the disposal grace.
  await runtime.advance(2000);
  await disposed;
  barrier.release();
  await run;
  await runtime.flush();

  const second = createShift({
    namespace: "lane",
    runtime,
    tasks,
  });

  accepted(await second.task("work").enqueue());
  expect((await second.run()).succeeded).toBe(1);
  expect(calls).toBe(1);
  await second.dispose();
});

test("cancelling between claim and invocation settles the job as cancelled without running it", async () => {
  const runtime = createMockRuntime();
  const barrier = createBarrier();
  let calls = 0;

  const jobs = createShift({
    namespace: "cancel-start",
    runtime,
    queue: withSession((session) => {
      const authorize = session.authorizeInvocation;

      session.authorizeInvocation = async (request) => {
        await barrier.arrive();

        return authorize(request);
      };
    }),
    tasks: {
      work: task({
        version: 1,
        run: () => {
          calls += 1;
        },
      }),
    },
  });

  const handle = accepted(await jobs.task("work").enqueue());
  const run = jobs.run();

  await barrier.reached;
  await handle.cancel();
  barrier.release();
  await run;
  expect(calls).toBe(0);
  expect(await handle.read()).toMatchObject({
    value: { state: "cancelled" },
  });
  await jobs.dispose();
});

test("a handler that returned is not retried as a timeout while its checkpoint is still flushing", async () => {
  const runtime = createMockRuntime();
  const barrier = createBarrier();

  const jobs = createShift({
    namespace: "late-timeout",
    runtime,
    queue: withSession((session) => {
      const checkpoint = session.checkpoint;

      session.checkpoint = async (request) => {
        await barrier.arrive();

        return checkpoint(request);
      };
    }),
    tasks: {
      work: task({
        version: 1,
        timeout: "1s",
        checkpoint: z.object({ page: z.number() }),
        retry: { maxRetries: 3 },
        run: (_input, context) => {
          context.saveCheckpoint({ page: 1 }).catch(() => {});
        },
      }),
    },
  });

  const handle = accepted(await jobs.task("work").enqueue());
  const run = jobs.run();

  await barrier.reached;
  await runtime.advance(1500);
  barrier.release();
  await run;
  expect(await handle.read()).toMatchObject({
    value: { state: "succeeded", counts: { failure: 0 } },
  });
  await jobs.dispose();
});

test("a handler that keeps outlasting its budget without progress is quarantined", async () => {
  const runtime = createMockRuntime();
  let calls = 0;

  const jobs = createShift({
    namespace: "overrun",
    runtime,
    tasks: {
      slow: task({
        version: 1,
        run: (_input, context) =>
          new Promise<void>((resolve) => {
            calls += 1;
            context.signal.addEventListener("abort", () => resolve());
          }),
      }),
    },
  });

  const handle = accepted(await jobs.task("slow").enqueue());

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const run = jobs.run({ budget: "10s" });

    await runtime.advance(10_001);
    await run;
    await runtime.advance(2000);
  }

  expect(calls).toBe(3);
  expect(await handle.read()).toMatchObject({
    value: { state: "quarantined", error: { code: "NO_PROGRESS" } },
  });
  await jobs.dispose();
});

test("payload keys named __proto__ are rejected instead of being dropped on persist", async () => {
  const jobs = createShift({
    namespace: "proto",
    tasks: {
      work: task({
        version: 1,
        input: z.record(z.string(), z.number()),
        run: () => {},
      }),
    },
  });

  expect(
    await jobs.task("work").enqueue(JSON.parse('{"a":1,"__proto__":2}')),
  ).toMatchObject({ status: "rejected", error: { code: "VALIDATION" } });
  await jobs.dispose();
});

test("plain data of another realm is accepted, and its Date, Map or class instance is not", async () => {
  const jobs = createShift({
    namespace: "realms",
    tasks: {
      work: task({ version: 1, input: z.any(), run: () => {} }),
    },
  });

  const enqueue = (source: string) =>
    jobs.task("work").enqueue(runInNewContext(source));

  const job = accepted(await enqueue("({ page: { ids: [1, 2] } })"));

  expect(await job.read()).toMatchObject({
    value: { input: { page: { ids: [1, 2] } } },
  });

  for (const source of [
    "({ at: new Date(0) })",
    "({ seen: new Map() })",
    "({ draft: new (class Draft {})() })",
  ]) {
    expect(await enqueue(source)).toMatchObject({
      status: "rejected",
      error: { code: "VALIDATION" },
    });
  }

  await jobs.dispose();
});

test("a controlled settlement resets the consecutive no-progress count", async () => {
  const session = await createMockQueue().open({
    namespace: "consecutive",
    configuration: {
      concurrency: 2,
      capacity: 10,
      installation: null,
      requireBinding: false,
    },
  });

  const claim = async (at: number) => {
    const job = await session.readJob("job");

    if (job === null) {
      throw new Error("Fixture disappeared.");
    }

    const claimed = await session.claim({
      job,
      task: job.task,
      at,
      duration: 1000,
      runner: { id: `runner-${at}` },
      execution: { id: `execution-${at}` },
    });

    if (
      claimed.status !== "applied" ||
      claimed.job.lifecycle.state !== "running"
    ) {
      throw new Error("Claim failed.");
    }

    return claimed.job.lifecycle.lease;
  };

  try {
    await session.submit(createSubmission("job"));

    await claim(1000);
    await session.recover({ at: 2001, limit: 10 });
    await claim(4000);
    await session.recover({ at: 5001, limit: 10 });

    const lease = await claim(7000);

    await session.settle({
      lease,
      at: 7001,
      outcome: { status: "yielded", delay: 0 },
    });
    await claim(10_000);
    await session.recover({ at: 11_001, limit: 10 });
    expect((await session.readJob("job"))?.lifecycle.state).toBe("queued");
  } finally {
    await session.close();
  }
});

test("repeating a dedupe key with a later expiry joins the pending job, while a different input conflicts", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "dedupe",
    runtime,
    tasks: {
      sync: task({ version: 1, input: z.string(), run: () => {} }),
    },
  });

  const first = accepted(
    await jobs.task("sync").enqueue("a", {
      dedupe: { key: ["account"], mode: "join-pending" },
      timing: { expires: { at: runtime.now() + 60_000 } },
    }),
  );

  const second = accepted(
    await jobs.task("sync").enqueue("a", {
      dedupe: { key: ["account"], mode: "join-pending" },
      timing: { expires: { at: runtime.now() + 61_000 } },
    }),
  );

  expect(second.id).toBe(first.id);
  expect(
    await jobs.task("sync").enqueue("b", {
      dedupe: { key: ["account"], mode: "join-pending" },
    }),
  ).toMatchObject({ status: "rejected", error: { code: "DEDUPE_CONFLICT" } });
  await jobs.dispose();
});

test("a succeeded job keeps no stale progress from a throttled update", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "settled-progress",
    runtime,
    tasks: {
      work: task({
        run: (_input, context) => {
          context.reportProgress({ completed: 1, total: 2 });
        },
      }),
    },
  });

  const job = accepted(await jobs.task("work").enqueue());

  await jobs.run();
  expect(await job.read()).toMatchObject({
    value: { state: "succeeded", progress: null },
  });
  await jobs.dispose();
});

test("job handles are cached in a bounded set: idle ones age out and watched ones stay", async () => {
  const jobs = createShift({
    namespace: "handle-cache",
    tasks: { work: task({ run: () => {} }) },
  });

  const watched = jobs.job("watched");
  const unsubscribe = watched.subscribe(() => {});
  const idle = jobs.job("idle");

  for (let index = 0; index < 1200; index += 1) {
    jobs.job(`other-${index}`);
  }

  expect(jobs.job("watched")).toBe(watched);
  expect(jobs.job("idle")).not.toBe(idle);
  unsubscribe();
  await jobs.dispose();
});

test("a runner that cannot claim because the namespace is full stops scanning instead of writing for every queued job", async () => {
  const runtime = createMockRuntime();
  const queue = createMockQueue();
  let attempts = 0;

  const jobs = createShift({
    namespace: "saturated",
    runtime,
    limits: { concurrency: 1 },
    queue: {
      ...queue,
      open: async (options: Parameters<typeof queue.open>[0]) => {
        const session = await queue.open(options);
        const claim = session.claim;

        session.claim = async (request) => {
          attempts += 1;

          return claim(request);
        };

        return session;
      },
    },
    tasks: { hold: task({ run: () => {} }) },
  });

  const first = accepted(await jobs.task("hold").enqueue());

  for (let index = 0; index < 19; index += 1) {
    accepted(await jobs.task("hold").enqueue());
  }

  // Another process holds the only slot, so this runner has no local reservation to refuse first.
  const other = await queue.open({
    namespace: "saturated",
    configuration: {
      concurrency: 1,
      capacity: 10_000,
      installation: null,
      requireBinding: false,
    },
  });

  const stored = await other.readJob(first.id);

  if (stored === null) {
    throw new Error("The accepted job disappeared.");
  }

  await other.claim({
    job: stored,
    task: stored.task,
    runner: { id: "other-process" },
    execution: { id: "other-process:execution" },
    at: runtime.now(),
    duration: 60_000,
  });

  try {
    expect((await jobs.run()).started).toBe(0);
    expect(attempts).toBe(1);
  } finally {
    await other.close();
    await jobs.dispose();
  }
});
