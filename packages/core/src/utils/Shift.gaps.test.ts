import { expect, test } from "vitest";
import { z } from "zod";

import type { StandardSchema } from "src/types/StandardSchema";
import { accepted } from "src/mock/accepted";
import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { createMockScheduler } from "src/mock/createMockScheduler";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

test("a task version that is not a positive safe integer is a misconfiguration", () => {
  for (const version of [0, -1, 1.5, Number.NaN, 2 ** 53]) {
    expect(() => task({ version, run: () => {} })).toThrow(
      expect.objectContaining({ code: "INVALID_CONFIGURATION" }),
    );
  }
});

test("a stored checkpoint reaches the migration, and the migrated checkpoint reaches the handler", async () => {
  const runtime = createMockRuntime();
  const queue = createMockQueue();

  const previous = createShift({
    namespace: "checkpointed",
    runtime,
    queue,
    tasks: {
      work: task({
        version: 1,
        checkpoint: z.number(),
        run: async (_input, context) => {
          await context.saveCheckpoint(4);

          return context.yield();
        },
      }),
    },
  });

  const queued = accepted(await previous.task("work").enqueue());

  expect((await previous.run()).yielded).toBe(1);
  await previous.dispose();
  await runtime.advance(1000);

  const seen: Array<string | number | undefined> = [];

  const current = createShift({
    namespace: "checkpointed",
    runtime,
    queue,
    tasks: {
      work: task({
        version: 2,
        checkpoint: z.string(),
        migrations: {
          1: ({ checkpoint }) => ({
            input: undefined,
            checkpoint: `page-${JSON.stringify(checkpoint)}`,
          }),
        },
        run: (_input, context) => {
          seen.push(context.checkpoint);
        },
      }),
    },
  });

  try {
    expect((await current.run()).succeeded).toBe(1);
    expect(seen).toEqual(["page-4"]);
    expect(await current.job(queued.id).read()).toMatchObject({
      value: { state: "succeeded", task: { version: 2 } },
    });
  } finally {
    await current.dispose();
  }
});

test("a job cancelled while its migration runs stays cancelled and never runs", async () => {
  const runtime = createMockRuntime();
  const queue = createMockQueue();

  const previous = createShift({
    namespace: "racing-migration",
    runtime,
    queue,
    tasks: { work: task({ version: 1, run: () => {} }) },
  });

  const queued = accepted(await previous.task("work").enqueue());

  let ran = 0;

  const current = createShift({
    namespace: "racing-migration",
    runtime,
    queue,
    tasks: {
      work: task({
        version: 2,
        migrations: {
          1: async () => {
            // Another process cancels the job between the scan and the migration commit.
            await previous.job(queued.id).cancel();

            return { input: undefined, checkpoint: undefined };
          },
        },
        run: () => {
          ran += 1;
        },
      }),
    },
  });

  try {
    expect(await current.run()).toMatchObject({
      started: 0,
      infrastructure: 0,
    });
    expect(current.diagnostics.get()).toEqual([]);
    expect(ran).toBe(0);
    expect(await current.job(queued.id).read()).toMatchObject({
      value: { state: "cancelled", task: { version: 1 } },
    });
  } finally {
    await previous.dispose();
    await current.dispose();
  }
});

test("a migration that produces input for a task without an input schema is quarantined", async () => {
  const runtime = createMockRuntime();
  const queue = createMockQueue();

  const previous = createShift({
    namespace: "schemaless-target",
    runtime,
    queue,
    tasks: { work: task({ version: 1, input: z.number(), run: () => {} }) },
  });

  const queued = accepted(await previous.task("work").enqueue(1));

  await previous.dispose();

  const current = createShift({
    namespace: "schemaless-target",
    runtime,
    queue,
    tasks: {
      work: task({
        version: 2,
        migrations: { 1: ({ input }) => ({ input, checkpoint: undefined }) },
        run: () => {},
      }),
    },
  });

  try {
    expect((await current.run()).started).toBe(0);
    expect(await current.job(queued.id).read()).toMatchObject({
      value: { state: "quarantined" },
    });
  } finally {
    await current.dispose();
  }
});

test("a Standard Schema rejection names at most three paths, reading object path segments by key", async () => {
  const schema: StandardSchema<string, string> = {
    "~standard": {
      version: 1,
      vendor: "fixture",
      validate: () => ({
        issues: [
          {
            message: "secret value 1",
            path: [{ key: "user" }, { key: "email" }],
          },
          { message: "secret value 2", path: ["items", 3] },
          { message: "secret value 3" },
          { message: "secret value 4", path: ["fourth"] },
        ],
      }),
    },
  };

  const jobs = createShift({
    namespace: "standard-issues",
    tasks: { work: task({ input: schema, run: () => {} }) },
  });

  try {
    const answer = await jobs.task("work").enqueue("x");

    expect(answer).toMatchObject({
      status: "rejected",
      error: {
        code: "VALIDATION",
        message:
          "The task schema rejected the value at user.email, items.3, the root.",
      },
    });
  } finally {
    await jobs.dispose();
  }
});

test("explanations and queries report jobs whose task is unknown or newer than this build", async () => {
  const runtime = createMockRuntime();
  const queue = createMockQueue();

  const newer = createShift({
    namespace: "incompatible",
    runtime,
    queue,
    tasks: {
      work: task({ version: 2, run: () => {} }),
      removed: task({ run: () => {} }),
    },
  });

  const future = accepted(await newer.task("work").enqueue());
  const orphan = accepted(await newer.task("removed").enqueue());

  await newer.dispose();

  const older = createShift({
    namespace: "incompatible",
    runtime,
    queue,
    tasks: { work: task({ version: 1, run: () => {} }) },
  });

  try {
    expect(await older.job(future.id).explain()).toMatchObject({
      blockers: expect.arrayContaining([
        { kind: "task", reason: "future-version" },
      ]),
    });
    expect(await older.job(orphan.id).explain()).toMatchObject({
      blockers: expect.arrayContaining([
        { kind: "task", reason: "unavailable" },
      ]),
    });
    expect(await older.job(orphan.id).read()).toMatchObject({
      value: { payload: "incompatible", reason: "task-unavailable" },
    });
    expect((await older.run()).started).toBe(0);
  } finally {
    await older.dispose();
  }
});

test("a queued job past its start deadline is explained as expired", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "deadline",
    runtime,
    tasks: { work: task({ run: () => {} }) },
  });

  try {
    const queued = accepted(
      await jobs
        .task("work")
        .enqueue({ timing: { expires: { at: runtime.now() + 5000 } } }),
    );

    await runtime.advance(6000);
    expect(await queued.explain()).toMatchObject({
      blockers: expect.arrayContaining([{ kind: "timing", reason: "expired" }]),
    });
  } finally {
    await jobs.dispose();
  }
});

test("waiting with an already aborted signal rejects at once", async () => {
  const jobs = createShift({
    namespace: "aborted-wait",
    tasks: { work: task({ run: () => {} }) },
  });

  try {
    const queued = accepted(await jobs.task("work").enqueue());
    const controller = new AbortController();

    controller.abort();
    await expect(
      queued.wait({ signal: controller.signal }),
    ).rejects.toMatchObject({ code: "CANCELLED" });
  } finally {
    await jobs.dispose();
  }
});

test("disposal resolves even when the storage driver fails to close", async () => {
  const memory = createMockQueue();

  const jobs = createShift({
    namespace: "failing-close",
    queue: {
      ...memory,
      open: async (request) => {
        const session = await memory.open(request);
        const close = session.close;

        session.close = () =>
          close().then(() => Promise.reject(new Error("driver close failed")));

        return session;
      },
    },
    tasks: { work: task({ run: () => {} }) },
  });

  await jobs.ready();
  await expect(jobs.dispose()).resolves.toBeUndefined();
});

test("reading a job id that was never enqueued reports missing, not an error", async () => {
  const jobs = createShift({
    namespace: "missing-job",
    tasks: { work: task({ run: () => {} }) },
  });

  try {
    expect(await jobs.job("never-enqueued").read()).toEqual({
      status: "missing",
    });
    expect(await jobs.task("work").job("never-enqueued").read()).toEqual({
      status: "missing",
    });
  } finally {
    await jobs.dispose();
  }
});

test("an option that fails every union branch is reported at the branch that got furthest", async () => {
  const jobs = createShift({
    namespace: "union-issues",
    tasks: { work: task({ run: () => {} }) },
  });

  try {
    expect(
      // @ts-expect-error notBefore is a timestamp; the delay branch fails shallower, at an unknown key.
      await jobs.task("work").enqueue({ timing: { notBefore: "soon" } }),
    ).toMatchObject({
      status: "rejected",
      error: {
        code: "VALIDATION",
        message: "The enqueue options are not valid at timing.notBefore.",
      },
    });
  } finally {
    await jobs.dispose();
  }
});

test("a native callback is refused when the stored intent was made with other registration options", async () => {
  const runtime = createMockRuntime();
  const queue = createMockQueue();
  const scheduler = createMockScheduler();
  let calls = 0;

  const tasks = {
    sync: task({
      run: () => {
        calls += 1;
      },
    }),
  };

  const first = createShift({
    namespace: "native-options",
    runtime,
    queue,
    scheduler,
    tasks,
  });

  first.background.define();
  await first.background.enable();
  accepted(await first.task("sync").enqueue());
  await first.dispose();

  const second = createShift({
    namespace: "native-options",
    runtime,
    queue,
    scheduler: { ...scheduler, signature: "mock-v2" },
    tasks,
  });

  try {
    second.background.define();
    runtime.setAppState("background");
    expect(await scheduler.controls.deliver()).toMatchObject({ started: 0 });
    expect(calls).toBe(0);
  } finally {
    await second.dispose();
  }
});
