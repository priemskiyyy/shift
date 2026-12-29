import { expect, test } from "vitest";
import { z } from "zod";

import { accepted } from "src/mock/accepted";
import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { createMockScheduler } from "src/mock/createMockScheduler";
import { createNetwork, OFFLINE } from "src/utils/network.fixture";
import { createShift } from "src/utils/Shift.fixture";
import { ShiftError } from "src/utils/ShiftError";
import { task } from "src/utils/task";

test("explanations show independent delivery and admission blockers without executing application code", async () => {
  const runtime = createMockRuntime();
  const scheduler = createMockScheduler();
  let calls = 0;

  const jobs = createShift({
    namespace: "explain-owner",
    runtime,
    scheduler,
    installation: { identity: null },
    network: createNetwork({ initial: OFFLINE }).network,
    tasks: {
      work: task({
        version: 1,
        input: z.string(),
        owned: true,
        constraints: { network: "online" },
        run: () => {
          calls += 1;
        },
      }),
    },
  });

  const owner = await jobs.owners.activate({
    key: ["account"],
    generation: "one",
  });

  const job = accepted(
    await jobs
      .task("work")
      .enqueue("account", { owner, timing: { delay: { minutes: 1 } } }),
  );

  const blocked = [
    { kind: "owner", reason: "paused" },
    { kind: "installation", reason: "unverified" },
    { kind: "timing", reason: "delayed" },
    {
      kind: "network",
      required: "online",
      verification: "preflight-required",
    },
    { kind: "foreground", reason: "inactive" },
  ];

  await owner.pause();
  runtime.setAppState("background");
  await jobs.background.enable();
  expect(await job.explain()).toMatchObject({
    status: "ready",
    job: { id: job.id, state: "queued" },
    blockers: [...blocked, { kind: "scheduler", reason: "unobserved" }],
    execution: { lease: { valid: false }, physical: { available: true } },
    scheduling: { desired: { enabled: true } },
    storage: { capabilities: { persistence: "ephemeral" } },
  });
  expect(calls).toBe(0);
  expect(scheduler.controls.registered()).toBe(false);
  jobs.background.define();
  expect(await job.explain()).toMatchObject({
    blockers: [
      ...blocked,
      { kind: "scheduler", reason: "registration-missing" },
    ],
  });
  expect(scheduler.controls.registered()).toBe(false);
  await jobs.background.refresh();
  scheduler.controls.availability("restricted");
  expect(await job.explain()).toMatchObject({
    blockers: [...blocked, { kind: "scheduler", reason: "unavailable" }],
  });
  expect(await jobs.job("missing").explain()).toEqual({ status: "missing" });
  await jobs.dispose();
});

test("explanations distinguish durable leases from physical reservations and completed work", async () => {
  const runtime = createMockRuntime();

  let finish = () => {};

  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });

  const jobs = createShift({
    namespace: "explain-capacity",
    runtime,
    tasks: {
      work: task({
        version: 1,
        run: () => pending,
      }),
    },
    limits: { concurrency: 1 },
  });

  const first = accepted(await jobs.task("work").enqueue());
  const second = accepted(await jobs.task("work").enqueue());
  const run = jobs.run();

  await runtime.flush();

  const idle = [
    { kind: "foreground", reason: "stopped" },
    { kind: "scheduler", reason: "disabled" },
  ];

  const full = [
    { kind: "capacity", scope: "namespace" },
    { kind: "capacity", scope: "physical" },
  ];

  expect(await first.explain()).toMatchObject({
    execution: { lease: { valid: true } },
    blockers: [{ kind: "lifecycle", reason: "leased" }, ...full, ...idle],
  });
  expect(await second.explain()).toMatchObject({
    blockers: [...full, ...idle],
  });
  finish();
  await run;
  expect(await first.explain()).toMatchObject({
    execution: { lease: { valid: false }, physical: { available: true } },
    blockers: [{ kind: "lifecycle", reason: "terminal" }, ...idle],
  });
  await jobs.dispose();
});

test("a queued job that every admission rule accepts reports no blockers", async () => {
  const jobs = createShift({
    namespace: "explain-open",
    scheduler: createMockScheduler(),
    tasks: { work: task({ version: 1, run: () => {} }) },
  });

  jobs.background.define();
  await jobs.background.enable();
  await jobs.background.refresh();

  const job = accepted(await jobs.task("work").enqueue());

  await jobs.start();
  expect(await job.explain()).toMatchObject({
    job: { state: "queued" },
    blockers: [],
  });
  await jobs.stop();
  await jobs.dispose();
});

test("waiting validates before subscribing, cleans up on timeout and disposal, and never cancels the job", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "wait-cleanup",
    runtime,
    tasks: { work: task({ version: 1, run: () => {} }) },
  });

  const job = accepted(await jobs.task("work").enqueue());

  await expect(
    job.wait({ timeout: { milliseconds: -1 } }),
  ).rejects.toMatchObject({ code: "INVALID_CONFIGURATION" });
  expect(runtime.pendingTimers()).toBe(0);

  const timeout = expect(
    job.wait({ timeout: { milliseconds: 10 } }),
  ).rejects.toMatchObject({ code: "TIMEOUT" });

  await runtime.advance(10);
  await timeout;
  expect(runtime.pendingTimers()).toBe(0);
  expect(await job.read()).toMatchObject({ value: { state: "queued" } });

  const disposed = expect(job.wait()).rejects.toMatchObject({
    code: "DISPOSED",
  });

  await jobs.dispose();
  await disposed;
  expect(runtime.pendingTimers()).toBe(0);
});

test("an ambiguous submission is reported as unknown and recovered by enqueueing again with the same request id", async () => {
  const runtime = createMockRuntime();
  const memory = createMockQueue();
  let recoverable = false;

  const jobs = createShift({
    namespace: "unknown-submission",
    runtime,
    queue: {
      ...memory,
      open: async (request) => {
        const session = await memory.open(request);
        const submit = session.submit;
        const read = session.readSubmission;

        session.submit = async (submission) => {
          await submit(submission);
          throw new ShiftError({
            code: "SUBMISSION_UNKNOWN",
            message: "Lost acknowledgement.",
          });
        };

        session.readSubmission = (...arguments_) => {
          if (!recoverable) {
            return Promise.resolve(null);
          }

          return read(...arguments_);
        };

        return session;
      },
    },
    tasks: { work: task({ version: 1, run: () => {} }) },
  });

  expect(
    await jobs.task("work").enqueue({ request: { id: "request" } }),
  ).toEqual({ status: "unknown", request: { id: "request" } });
  recoverable = true;

  const recovered = await jobs
    .task("work")
    .enqueue({ request: { id: "request" } });

  expect(recovered.status).toBe("accepted");
  expect((await jobs.query().read()).status).toBe("ready");
  expect((await jobs.run()).succeeded).toBe(1);
  await jobs.dispose();
});

test("disposal finishes within its grace even when opening is stalled and closes a late connection", async () => {
  const runtime = createMockRuntime();
  const memory = createMockQueue();

  let finish = () => {};

  let closed = 0;

  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });

  const jobs = createShift({
    namespace: "dispose-opening",
    runtime,
    queue: {
      ...memory,
      open: async (request) => {
        await pending;

        const session = await memory.open(request);
        const close = session.close;

        session.close = async () => {
          closed += 1;
          await close();
        };

        return session;
      },
    },
    tasks: {},
  });

  const ready = expect(jobs.ready()).rejects.toMatchObject({
    code: "DISPOSED",
  });

  const disposal = jobs.dispose();

  expect(jobs.dispose()).toBe(disposal);
  await runtime.advance(2001);
  await disposal;
  expect(jobs.status.get()).toEqual({ status: "disposed" });
  expect(closed).toBe(0);
  finish();
  await ready;
  expect(closed).toBe(1);
  expect(runtime.pendingTimers()).toBe(0);
});

test("invalid continuation data and cancellation reasons cannot corrupt durable records", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "invalid-commands",
    runtime,
    tasks: {
      work: task({
        version: 1,
        run: (_input, context) =>
          context.defer({ reason: "later", until: Number.NaN }),
      }),
    },
  });

  const job = accepted(await jobs.task("work").enqueue());

  await expect(job.cancel({ reason: "" })).rejects.toMatchObject({
    code: "VALIDATION",
  });
  expect(await job.read()).toMatchObject({ value: { state: "queued" } });
  expect((await jobs.run()).failed).toBe(1);
  expect(await job.read()).toMatchObject({ value: { state: "failed" } });
  await jobs.dispose();
});

test("enqueue bounds asynchronous schema validation before opening storage or accepting work", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "validation-budget",
    runtime,
    tasks: {
      work: task({
        version: 1,
        input: z.string().refine(() => new Promise<boolean>(() => {})),
        run: () => {},
      }),
    },
  });

  const submission = jobs.task("work").enqueue("input");

  await runtime.advance(5001);
  expect(await submission).toMatchObject({
    status: "rejected",
    error: { code: "TIMEOUT" },
  });
  expect(jobs.status.get()).toEqual({ status: "uninitialized" });
  await jobs.dispose();
});

test("scheduler reconciliation converges when disable races an in-flight registration", async () => {
  const runtime = createMockRuntime();
  const scheduler = createMockScheduler();

  let finish = () => {};

  let entered = () => {};

  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });

  const registering = new Promise<void>((resolve) => {
    entered = resolve;
  });

  const jobs = createShift({
    namespace: "scheduler-race",
    runtime,
    tasks: {},
    scheduler: {
      ...scheduler,
      define: (host) => {
        const definition = scheduler.define(host);

        return {
          ...definition,
          reconcile: async (intent) => {
            if (intent.enabled) {
              entered();
              await pending;
            }

            return definition.reconcile(intent);
          },
        };
      },
    },
  });

  jobs.background.define();

  const enabling = jobs.background.enable();

  await registering;
  expect(await jobs.background.disable()).toMatchObject({
    desired: { enabled: false },
  });
  finish();
  expect(await enabling).toMatchObject({
    desired: { enabled: false },
    observed: { registered: false },
  });
  expect(scheduler.controls.registered()).toBe(false);
  await jobs.dispose();
});

test("owner handles capture descriptors, observe revisions, and keep independent subscriptions", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "owner-observation",
    runtime,
    tasks: {},
  });

  const owner = await jobs.owners.activate({
    key: ["account"],
    generation: "one",
  });

  const options = { key: ["account"], generation: "one" };
  const same = jobs.owners.get(options);

  options.generation = "changed";
  expect(same).toBe(owner);
  expect(jobs.owners.get({ key: ["account"], generation: "one" })).toBe(owner);

  const updates: string[] = [];

  const unsubscribe = owner.subscribe(() => {
    updates.push(owner.get().status);
  });

  await runtime.flush();
  expect(await owner.read()).toMatchObject({
    value: { state: "active", key: ["account"], generation: "one" },
  });
  expect(JSON.stringify(owner.get())).not.toContain("v1:");
  await owner.pause();
  expect(owner.get()).toMatchObject({ value: { state: "paused" } });
  await owner.resume();
  expect(owner.get()).toMatchObject({ value: { state: "active" } });
  expect(updates).toContain("ready");
  unsubscribe();
  expect(runtime.pendingTimers()).toBe(0);
  await expect(
    jobs.owners.activate({ key: ["other"], generation: "" }),
  ).rejects.toMatchObject({ code: "VALIDATION" });
  await jobs.dispose();
});

test("a failed storage opening can be retried without replacing task and query handles", async () => {
  const runtime = createMockRuntime();
  const memory = createMockQueue();
  let attempts = 0;

  const jobs = createShift({
    namespace: "open-retry",
    runtime,
    queue: {
      ...memory,
      open: (request) => {
        attempts += 1;

        if (attempts === 1) {
          return Promise.reject(
            new ShiftError({ code: "QUEUE_IO", message: "Opening failed." }),
          );
        }

        return memory.open(request);
      },
    },
    tasks: { work: task({ version: 1, run: () => {} }) },
  });

  const handle = jobs.task("work");
  const query = handle.query();

  expect(handle.query()).toBe(query);
  expect(await query.read()).toMatchObject({ status: "error" });
  expect(jobs.status.get()).toMatchObject({ status: "error" });
  await jobs.ready();
  expect(jobs.task("work")).toBe(handle);

  const job = accepted(await handle.enqueue());

  expect(handle.job(job.id)).toBe(job);
  expect(jobs.job(job.id)).toBe(jobs.job(job.id));
  expect(jobs.query()).toBe(jobs.query());
  expect(await query.read()).toMatchObject({ status: "ready" });
  await jobs.dispose();
});

test("foreground polling observes external commits while remaining passive and releases its last timer", async () => {
  const runtime = createMockRuntime();
  const memory = createMockQueue();
  const tasks = { work: task({ version: 1, run: () => {} }) };

  const reader = createShift({
    namespace: "polling",
    runtime,
    tasks,
    queue: {
      ...memory,
      open: async (request) => {
        const session = await memory.open(request);

        session.observe = () => () => {};

        return session;
      },
    },
  });

  const writer = createShift({
    namespace: "polling",
    queue: memory,
    tasks,
  });

  const queued = accepted(await writer.task("work").enqueue());
  const watched = reader.job(queued.id);
  const unsubscribe = watched.subscribe(() => {});

  await runtime.flush();
  expect(watched.get()).toMatchObject({ value: { state: "queued" } });
  await queued.cancel();
  expect(watched.get()).toMatchObject({ value: { state: "queued" } });
  await runtime.advance(2001);
  expect(watched.get()).toMatchObject({
    value: { state: "cancelled", counts: { execution: 0 } },
  });
  runtime.setAppState("background");
  expect(runtime.pendingTimers()).toBe(0);
  runtime.setAppState("active");
  await runtime.flush();
  unsubscribe();
  expect(runtime.pendingTimers()).toBe(0);
  await reader.dispose();
  await writer.dispose();
});

test("a schema that stalls during hydration produces a bounded read error with the previous snapshot", async () => {
  const runtime = createMockRuntime();
  let stalled = false;

  const jobs = createShift({
    namespace: "read-validation",
    runtime,
    tasks: {
      work: task({
        version: 1,
        input: z.string().refine(() => {
          if (stalled) {
            return new Promise<boolean>(() => {});
          }

          return true;
        }),
        run: () => {},
      }),
    },
  });

  const job = accepted(await jobs.task("work").enqueue("raw"));

  await job.read();
  stalled = true;

  const reading = job.read();

  await runtime.advance(5001);
  expect(await reading).toMatchObject({
    status: "error",
    error: { code: "TIMEOUT" },
    previous: { state: "queued", input: "raw" },
  });
  await jobs.dispose();
});

test("a missing migration chain quarantines work and preserves its input for operator review", async () => {
  const runtime = createMockRuntime();
  const queue = createMockQueue();

  const original = createShift({
    namespace: "missing-migration",
    runtime,
    queue,
    tasks: { work: task({ version: 1, input: z.string(), run: () => {} }) },
  });

  const queued = accepted(await original.task("work").enqueue("preserved"));

  await original.dispose();

  const current = createShift({
    namespace: "missing-migration",
    runtime,
    queue,
    tasks: { work: task({ version: 2, input: z.string(), run: () => {} }) },
  });

  expect(await current.job(queued.id).explain()).toMatchObject({
    blockers: expect.arrayContaining([
      { kind: "task", reason: "migration-required" },
    ]),
  });
  expect((await current.run()).started).toBe(0);
  expect(await current.job(queued.id).read()).toMatchObject({
    value: { state: "quarantined", payload: "incompatible" },
  });
  expect(await current.job(queued.id).explain()).toMatchObject({
    blockers: expect.arrayContaining([
      { kind: "lifecycle", reason: "quarantined" },
    ]),
  });
  await current.dispose();

  const rollback = createShift({
    namespace: "missing-migration",
    runtime,
    queue,
    tasks: { work: task({ version: 1, input: z.string(), run: () => {} }) },
  });

  expect(await rollback.job(queued.id).read()).toMatchObject({
    value: {
      state: "quarantined",
      input: "preserved",
      counts: { execution: 0 },
    },
  });
  await rollback.dispose();
});

test("background status says whether a scheduler adapter was given at all", async () => {
  const bare = createShift({
    namespace: "no-scheduler",
    tasks: {},
  });

  const scheduled = createShift({
    namespace: "with-scheduler",
    scheduler: createMockScheduler(),
    tasks: {},
  });

  expect(bare.background.status.get()).toEqual({ status: "unconfigured" });
  expect(scheduled.background.status.get()).toEqual({
    status: "uninitialized",
  });
  await bare.dispose();
  await scheduled.dispose();
});

test("storage reports its kind at once and its facts once it is open", async () => {
  const jobs = createShift({
    namespace: "storage-report",
    tasks: {},
  });

  expect(jobs.storage).toMatchObject({ kind: "memory", facts: null });
  await jobs.ready();
  expect(jobs.storage.facts).toEqual({ kind: "memory" });
  expect(Object.isFrozen(jobs.storage)).toBe(true);
  await jobs.dispose();
});

test("background status stays unconfigured when a job is explained without a scheduler", async () => {
  const jobs = createShift({
    namespace: "unconfigured-explain",
    tasks: { work: task({ run: () => {} }) },
  });

  const job = accepted(await jobs.task("work").enqueue());

  await job.explain();
  await jobs.background.inspect();
  expect(jobs.background.status.get()).toEqual({ status: "unconfigured" });
  await jobs.dispose();
});
