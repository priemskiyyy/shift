import { expect, test } from "vitest";
import { z } from "zod";

import type { JsonValue } from "src/types/JsonValue";
import { accepted } from "src/mock/accepted";
import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { createMockScheduler } from "src/mock/createMockScheduler";
import { PermanentJobError } from "src/utils/PermanentJobError";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

test("ready, observation and define remain passive; an explicit run hydrates transformed output", async () => {
  const runtime = createMockRuntime();
  const scheduler = createMockScheduler();
  let calls = 0;

  const jobs = createShift({
    namespace: "passive",
    runtime,
    scheduler,
    tasks: {
      double: task({
        version: 1,
        input: z.string().transform((value) => Number.parseInt(value, 10)),
        output: z.string().transform((value) => Number.parseInt(value, 10)),
        run: (input) => {
          calls += 1;

          return (input * 2).toString();
        },
      }),
    },
  });

  jobs.background.define();
  await jobs.ready();

  const handle = accepted(await jobs.task("double").enqueue("4"));
  const unwatch = handle.subscribe(() => {});

  await handle.read();
  expect(calls).toBe(0);
  expect(scheduler.controls.registered()).toBe(false);
  expect((await jobs.run()).succeeded).toBe(1);
  expect(await handle.read()).toMatchObject({
    status: "ready",
    value: { state: "succeeded", input: 4, output: 8 },
  });
  expect(jobs.task("double")).toBe(jobs.task("double"));
  expect(handle).toBe(jobs.task("double").job(handle.id));
  unwatch();
  await jobs.dispose();
  expect(runtime.pendingTimers()).toBe(0);
});

test("delayed submission recovery fingerprints relative intent and retains the first eligible time", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "receipt",
    runtime,
    tasks: {
      sync: task({
        version: 1,
        input: z.object({ value: z.number() }),
        run: () => {},
      }),
    },
  });

  const input = { value: 1 };

  const queued = jobs.task("sync").enqueue(input, {
    request: { id: "same" },
    timing: { delay: { seconds: 10 } },
  });

  input.value = 999;

  const first = accepted(await queued);

  await runtime.advance(2000);

  const recovered = accepted(
    await jobs
      .task("sync")
      .enqueue(
        { value: 1 },
        { request: { id: "same" }, timing: { delay: { seconds: 10 } } },
      ),
  );

  expect(recovered.id).toBe(first.id);
  expect(await first.read()).toMatchObject({
    value: { input: { value: 1 }, timestamps: { eligible: 1_010_000 } },
  });
  expect(
    await jobs
      .task("sync")
      .enqueue(
        { value: 2 },
        { request: { id: "same" }, timing: { delay: { seconds: 10 } } },
      ),
  ).toMatchObject({
    status: "rejected",
    error: { code: "SUBMISSION_CONFLICT" },
  });
  await jobs.dispose();
});

test("ordered checkpoint writes finish before success and persist schema input", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "checkpoints",
    runtime,
    tasks: {
      sync: task({
        version: 1,
        checkpoint: z.string().transform((value) => Number.parseInt(value, 10)),
        run: async (_input, context) => {
          const first = context.saveCheckpoint("1");
          const second = context.saveCheckpoint("2");

          await Promise.all([first, second]);
        },
      }),
    },
  });

  const handle = accepted(await jobs.task("sync").enqueue());

  await jobs.run();
  expect(await handle.read()).toMatchObject({
    value: { state: "succeeded", checkpoint: 2 },
  });
  await jobs.dispose();
});

test("yield continues with a checkpoint without consuming the retry budget", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "yield",
    runtime,
    tasks: {
      pages: task({
        version: 1,
        checkpoint: z.number(),
        run: async (_input, context) => {
          if (context.checkpoint === undefined) {
            await context.saveCheckpoint(1);

            return context.yield();
          }
        },
      }),
    },
  });

  const handle = accepted(await jobs.task("pages").enqueue());

  expect((await jobs.run()).yielded).toBe(1);
  expect(await handle.read()).toMatchObject({
    value: { state: "queued", counts: { failure: 0, yield: 1, execution: 1 } },
  });
  await runtime.advance(1000);
  await jobs.run();
  expect(await handle.read()).toMatchObject({
    value: { state: "succeeded", counts: { execution: 2, failure: 0 } },
  });
  await jobs.dispose();
});

test("a cancelled handler cannot record success even when its effect completes", async () => {
  const runtime = createMockRuntime();

  let finish = () => {};

  const barrier = new Promise<void>((resolve) => {
    finish = resolve;
  });

  const jobs = createShift({
    namespace: "cancel",
    runtime,
    tasks: { sync: task({ version: 1, run: () => barrier }) },
  });

  const handle = accepted(await jobs.task("sync").enqueue());
  const run = jobs.run();

  await runtime.flush();
  expect(await handle.cancel()).toMatchObject({ status: "requested" });
  finish();
  await run;
  expect(await handle.read()).toMatchObject({
    value: { state: "cancelled", effect: { outcome: "unknown" } },
  });
  await jobs.dispose();
});

test("retries are bounded by failure count and a permanent failure vetoes them", async () => {
  const runtime = createMockRuntime();
  let calls = 0;
  let permanentCalls = 0;

  const jobs = createShift({
    namespace: "retries",
    runtime,
    tasks: {
      temporary: task({
        version: 1,
        retry: {
          maxRetries: 1,
          backoff: {
            initial: { seconds: 1 },
            max: { seconds: 1 },
            jitter: "none",
          },
        },
        run: () => {
          calls += 1;
          throw new Error("private failure");
        },
      }),
      permanent: task({
        version: 1,
        retry: {
          maxRetries: 5,
        },
        run: () => {
          permanentCalls += 1;
          throw new PermanentJobError("veto");
        },
      }),
    },
  });

  const temporary = accepted(await jobs.task("temporary").enqueue());
  const permanent = accepted(await jobs.task("permanent").enqueue());

  await jobs.run();
  await runtime.advance(1000);
  await jobs.run();
  expect(calls).toBe(2);
  expect(permanentCalls).toBe(1);
  expect(await temporary.read()).toMatchObject({
    value: { state: "failed", counts: { failure: 2 } },
  });
  expect(await permanent.read()).toMatchObject({
    value: { state: "failed", counts: { failure: 1 } },
  });
  expect(JSON.stringify(await temporary.read())).not.toContain(
    "private failure",
  );
  await jobs.dispose();
});

test("foreground permission ends on an AppState transition", async () => {
  const runtime = createMockRuntime();
  let cancelled = false;

  const jobs = createShift({
    namespace: "lifecycle",
    runtime,
    tasks: {
      slow: task({
        version: 1,
        run: async (_input, context) =>
          new Promise<void>((resolve) => {
            context.signal.addEventListener("abort", () => {
              cancelled = true;
              resolve();
            });
          }),
      }),
    },
  });

  const handle = accepted(await jobs.task("slow").enqueue());
  const run = jobs.run();

  await runtime.flush();
  runtime.setAppState("background");
  await run;
  await runtime.flush();
  expect(cancelled).toBe(true);
  expect(await handle.read()).toMatchObject({
    value: { state: "queued", counts: { interruption: 1 } },
  });
  expect((await jobs.run()).started).toBe(0);
  await jobs.dispose();
});

test("uncooperative handlers retain a physical reservation after the opportunity returns", async () => {
  const runtime = createMockRuntime();

  let finish = () => {};

  let calls = 0;

  const barrier = new Promise<void>((resolve) => {
    finish = resolve;
  });

  const jobs = createShift({
    namespace: "physical",
    runtime,
    tasks: {
      slow: task({
        version: 1,
        run: () => {
          calls += 1;

          return barrier;
        },
      }),
    },
  });

  accepted(await jobs.task("slow").enqueue());

  const first = jobs.run({ budget: { seconds: 5 } });

  await runtime.advance(5000);
  await first;
  await runtime.advance(2000);
  expect((await jobs.run()).started).toBe(0);
  expect(calls).toBe(1);
  finish();
  await runtime.flush();
  expect((await jobs.run()).succeeded).toBe(1);
  expect(calls).toBe(2);
  await jobs.dispose();
});

test("owner pause and generation revocation fence execution and acceptance", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "ownership",
    runtime,
    tasks: {
      sync: task({
        version: 1,
        input: z.object({ account: z.string() }),
        owned: true,
        run: () => {},
      }),
    },
  });

  const owner = await jobs.owners.activate({ key: ["A"], generation: "1" });

  const handle = accepted(
    await jobs.task("sync").enqueue({ account: "A" }, { owner }),
  );

  await owner.pause();
  expect((await jobs.run()).started).toBe(0);
  await owner.resume();
  expect((await jobs.run()).succeeded).toBe(1);
  await owner.revoke();
  expect(
    await jobs.task("sync").enqueue({ account: "A" }, { owner }),
  ).toMatchObject({ status: "rejected", error: { code: "OWNER_REVOKED" } });
  await expect(
    jobs.owners.activate({ key: ["A"], generation: "1" }),
  ).rejects.toMatchObject({ code: "OWNER_REVOKED" });
  expect(await handle.read()).toMatchObject({ value: { state: "succeeded" } });
  await jobs.dispose();
});

test("migration keeps the job identity and future versions are left untouched", async () => {
  const runtime = createMockRuntime();
  const queue = createMockQueue();

  const old = createShift({
    namespace: "migration",
    runtime,
    queue,
    tasks: { sync: task({ version: 1, input: z.number(), run: () => {} }) },
  });

  const handle = accepted(await old.task("sync").enqueue(7));

  await old.dispose();

  const current = createShift({
    namespace: "migration",
    runtime,
    queue,
    tasks: {
      sync: task({
        version: 2,
        input: z.string(),
        migrations: {
          1: ({ input }) => ({
            input: `${input}`,
            checkpoint: undefined,
          }),
        },
        run: () => {},
      }),
    },
  });

  expect((await current.run()).succeeded).toBe(1);
  expect(await current.task("sync").job(handle.id).read()).toMatchObject({
    value: { task: { version: 2 }, input: "7" },
  });
  await current.dispose();

  const rollback = createShift({
    namespace: "migration",
    runtime,
    queue,
    tasks: { sync: task({ version: 1, input: z.number(), run: () => {} }) },
  });

  expect(await rollback.task("sync").job(handle.id).read()).toMatchObject({
    value: { payload: "incompatible", reason: "version" },
  });
  await rollback.dispose();
});

test("disabled native callbacks are inert and intent survives disposal", async () => {
  const runtime = createMockRuntime();
  const scheduler = createMockScheduler();
  const queue = createMockQueue();
  let calls = 0;

  const tasks = {
    sync: task({
      version: 1,
      run: () => {
        calls += 1;
      },
    }),
  };

  const first = createShift({
    namespace: "native",
    runtime,
    queue,
    scheduler,
    tasks,
  });

  first.background.define();
  accepted(await first.task("sync").enqueue());
  await scheduler.controls.deliver();
  expect(calls).toBe(0);
  expect(await first.background.enable()).toMatchObject({
    desired: { enabled: true },
    observed: { registered: true },
  });
  await first.dispose();

  const second = createShift({
    namespace: "native",
    runtime,
    queue,
    scheduler,
    tasks,
  });

  second.background.define();
  runtime.setAppState("background");
  await scheduler.controls.deliver();
  expect(calls).toBe(1);
  await second.background.disable();
  accepted(await second.task("sync").enqueue());
  await scheduler.controls.deliver();
  expect(calls).toBe(1);
  await second.dispose();
});

test("waiting may abort without cancelling a job; pruning preserves submission identity", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "waiting",
    runtime,
    tasks: {
      sync: task({ version: 1, output: z.string(), run: () => "large-result" }),
    },
  });

  const handle = accepted(
    await jobs.task("sync").enqueue({ request: { id: "retained" } }),
  );

  const controller = new AbortController();
  const waiting = handle.wait({ signal: controller.signal });

  const rejection = expect(waiting).rejects.toMatchObject({
    code: "CANCELLED",
  });

  controller.abort();
  await rejection;
  expect(await handle.read()).toMatchObject({ value: { state: "queued" } });
  await jobs.run();
  expect(await handle.wait()).toMatchObject({ value: { state: "succeeded" } });
  await jobs.prune({ before: runtime.now() });
  expect(await handle.read()).toMatchObject({ value: { payload: "pruned" } });
  expect(
    accepted(await jobs.task("sync").enqueue({ request: { id: "retained" } }))
      .id,
  ).toBe(handle.id);
  await jobs.dispose();
});

test("a migrated job runs under the new version's retry policy but keeps its priority", async () => {
  const runtime = createMockRuntime();
  const queue = createMockQueue();

  const old = createShift({
    namespace: "migrated-policy",
    runtime,
    queue,
    tasks: {
      sync: task({
        version: 1,
        run: () => {
          throw new Error("v1 never retries");
        },
      }),
    },
  });

  const handle = accepted(await old.task("sync").enqueue({ priority: 3 }));

  await old.dispose();

  const current = createShift({
    namespace: "migrated-policy",
    runtime,
    queue,
    tasks: {
      sync: task({
        version: 2,
        retry: { maxRetries: 2 },
        migrations: {
          1: ({ input }) => ({ input, checkpoint: undefined }),
        },
        run: () => {
          throw new Error("v2 retries twice");
        },
      }),
    },
  });

  await current.run();
  expect(await current.task("sync").job(handle.id).read()).toMatchObject({
    value: { state: "queued", reason: "retry", counts: { failure: 1 } },
  });
  await current.dispose();
});

test("a migration is keyed by an older version of the task", () => {
  const migration = ({
    input,
    checkpoint,
  }: {
    input: JsonValue | undefined;
    checkpoint: JsonValue | undefined;
  }) => ({ input, checkpoint });

  expect(() =>
    task({ version: 1, migrations: { 1: migration }, run: () => {} }),
  ).toThrow(expect.objectContaining({ code: "INVALID_CONFIGURATION" }));
  expect(() =>
    task({ version: 3, migrations: { 3: migration }, run: () => {} }),
  ).toThrow(expect.objectContaining({ code: "INVALID_CONFIGURATION" }));
  expect(() =>
    task({ version: 3, migrations: { 0: migration }, run: () => {} }),
  ).toThrow(expect.objectContaining({ code: "INVALID_CONFIGURATION" }));
  expect(() =>
    task({
      version: 3,
      migrations: { 1: migration, 2: migration },
      run: () => {},
    }),
  ).not.toThrow();
});

test("an opportunity services every runnable job even when claims race for the fairness slot", async () => {
  const jobs = createShift({
    namespace: "fairness-race",
    limits: { concurrency: 3 },
    tasks: {
      work: task({
        run: async () => {
          for (let tick = 0; tick < 5; tick += 1) {
            await Promise.resolve();
          }
        },
      }),
    },
  });

  for (let index = 0; index < 8; index += 1) {
    accepted(await jobs.task("work").enqueue());
  }

  const report = await jobs.run({ budget: { seconds: 30 } });

  expect(report.succeeded).toBe(8);
  expect(report.remaining).toBe(0);
  await jobs.dispose();
});

test("a native opportunity whose storage never opens fails instead of reporting finished work", async () => {
  const runtime = createMockRuntime();
  const scheduler = createMockScheduler();
  const queue = createMockQueue();

  const jobs = createShift({
    namespace: "slow-open",
    runtime,
    scheduler,
    queue: { ...queue, open: () => new Promise(() => {}) },
    tasks: {},
  });

  jobs.background.define();

  const delivered = expect(scheduler.controls.deliver()).rejects.toMatchObject({
    code: "QUEUE_IO",
  });

  await runtime.flush();
  await runtime.advance(5000);
  await delivered;

  // Closing waits out a storage that never opened, bounded by the grace period.
  const disposing = jobs.dispose();

  await runtime.advance(2000);
  await disposing;
});
