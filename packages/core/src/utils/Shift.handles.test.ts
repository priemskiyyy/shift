import { expect, test } from "vitest";
import { z } from "zod";

import type { JobState } from "src/types/JobState";
import type { RetryPolicy } from "src/types/RetryPolicy";
import { accepted } from "src/mock/accepted";
import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

test("query handles capture filters and reuse equivalent normalized options", async () => {
  const jobs = createShift({
    namespace: "query-capture",
    tasks: {
      work: task({
        version: 1,
        input: z.string(),
        owned: true,
        run: () => {},
      }),
    },
  });

  const owner = await jobs.owners.activate({
    key: ["account"],
    generation: "one",
  });

  const queued = accepted(
    await jobs.task("work").enqueue("account", { owner }),
  );

  const states: JobState[] = ["queued", "blocked"];
  const descriptor = { key: [...owner.key], generation: owner.generation };
  const filters = { owner: descriptor, states };
  const global = jobs.query(filters);
  const scoped = jobs.task("work").query(filters);

  states.splice(0, states.length, "failed");
  descriptor.generation = "changed";

  for (const query of [global, scoped]) {
    expect(await query.read()).toMatchObject({
      status: "ready",
      value: { items: [{ id: queued.id, state: "queued" }] },
    });
  }

  expect(
    jobs.query({
      states: ["blocked", "queued", "queued"],
      owner,
    }),
  ).toBe(global);
  expect(
    jobs.task("work").query({ states: ["blocked", "queued"], owner }),
  ).toBe(scoped);
  await jobs.dispose();
});

test("invalid query filters are rejected before opening storage", async () => {
  const jobs = createShift({
    namespace: "query-validation",
    tasks: { work: task({ version: 1, run: () => {} }) },
  });

  expect(() => jobs.query({ after: Number.NaN })).toThrow(
    expect.objectContaining({ code: "VALIDATION" }),
  );
  expect(() => jobs.task("work").query({ limit: 0 })).toThrow(
    expect.objectContaining({ code: "VALIDATION" }),
  );
  expect(() => jobs.query({ owner: { key: ["a"], generation: "" } })).toThrow(
    expect.objectContaining({ code: "VALIDATION" }),
  );
  expect(jobs.status.get()).toEqual({ status: "uninitialized" });
  await jobs.dispose();
});

test("task-scoped handles cannot cancel or explain a job from another task", async () => {
  const jobs = createShift({
    namespace: "task-identity",
    tasks: {
      first: task({ version: 1, run: () => {} }),
      second: task({ version: 1, run: () => {} }),
    },
  });

  const queued = accepted(await jobs.task("first").enqueue());
  const mismatched = jobs.task("second").job(queued.id);

  await expect(mismatched.cancel()).rejects.toMatchObject({
    code: "TASK_MISMATCH",
  });
  await expect(mismatched.explain()).rejects.toMatchObject({
    code: "TASK_MISMATCH",
  });
  expect(await mismatched.read()).toMatchObject({
    status: "error",
    error: { code: "TASK_MISMATCH" },
  });
  expect(await queued.read()).toMatchObject({ value: { state: "queued" } });
  expect(await jobs.job(queued.id).cancel()).toEqual({
    status: "cancelled-before-start",
  });
  await jobs.dispose();
});

test("handle identities and task metadata cannot be reassigned after construction", async () => {
  const definition = task({ version: 1, run: () => {} });

  const jobs = createShift({
    namespace: "immutable-identities",
    tasks: { work: definition },
  });

  const handle = jobs.task("work");
  const job = accepted(await handle.enqueue());

  const owner = await jobs.owners.activate({
    key: ["account"],
    generation: "one",
  });

  expect(Reflect.set(handle, "id", "other")).toBe(false);
  expect(Reflect.set(job, "id", "other")).toBe(false);
  expect(
    Reflect.set(owner, "descriptor", { key: "other", generation: "two" }),
  ).toBe(false);
  expect(Reflect.set(owner.descriptor, "generation", "two")).toBe(false);
  expect(Reflect.set(definition.implementation.identity, "version", 2)).toBe(
    false,
  );
  expect((await jobs.run()).succeeded).toBe(1);
  await jobs.dispose();
});

test("enqueueing again with the same request id recovers the scoped handle and schema transforms", async () => {
  const jobs = createShift({
    namespace: "typed-receipt",
    tasks: {
      work: task({
        version: 1,
        output: z.string().transform((value) => Number.parseInt(value, 10)),
        run: () => "42",
      }),
      other: task({ version: 1, run: () => {} }),
    },
  });

  const queued = accepted(
    await jobs.task("work").enqueue({ request: { id: "request" } }),
  );

  await jobs.run();

  const again = await jobs.task("work").enqueue({ request: { id: "request" } });

  if (again.status !== "accepted") {
    throw new Error("The accepted submission must remain recoverable.");
  }

  expect(again.job).toBe(queued);
  expect(await again.job.read()).toMatchObject({
    value: { state: "succeeded", output: 42 },
  });
  await jobs.dispose();
});

test("reentrant opening observers share one storage connection", async () => {
  const memory = createMockQueue();
  let opened = 0;

  const jobs = createShift({
    namespace: "reentrant-open",
    tasks: {},
    queue: {
      ...memory,
      open: (options) => {
        opened += 1;

        return memory.open(options);
      },
    },
  });

  const pending: Promise<void>[] = [];

  const unsubscribe = jobs.status.subscribe(() => {
    if (jobs.status.get().status === "opening") {
      pending.push(jobs.ready());
    }
  });

  await jobs.ready();
  await Promise.all(pending);
  expect(opened).toBe(1);
  unsubscribe();
  await jobs.dispose();
});

test("pruning captures options before awaiting storage and rejects invalid input while cold", async () => {
  const jobs = createShift({
    namespace: "prune-capture",
    tasks: { work: task({ version: 1, run: () => {} }) },
  });

  await expect(jobs.prune({ before: -1 })).rejects.toMatchObject({
    code: "VALIDATION",
  });
  expect(jobs.status.get()).toEqual({ status: "uninitialized" });

  const job = accepted(await jobs.task("work").enqueue());

  await jobs.run();

  const options = { before: 0 };
  const pruning = jobs.prune(options);

  options.before = Number.MAX_SAFE_INTEGER;
  expect(await pruning).toEqual({ pruned: 0 });
  expect(await job.read()).toMatchObject({ value: { payload: "available" } });
  await jobs.dispose();
});

test("payload pruning preserves settlement time and records the actual maintenance time", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "prune-timestamps",
    runtime,
    tasks: { work: task({ version: 1, run: () => {} }) },
  });

  const job = accepted(await jobs.task("work").enqueue());

  await jobs.run();

  const settled = runtime.now();

  await runtime.advance(1000);
  expect(await jobs.prune({ before: settled + 500 })).toEqual({ pruned: 1 });
  expect(await job.read()).toMatchObject({
    value: {
      payload: "pruned",
      timestamps: { settled, updated: runtime.now() },
    },
  });
  await jobs.dispose();
});

const migrations = [
  { name: "absent", checkpoint: undefined, state: "succeeded" },
  { name: "valid", checkpoint: "2", state: "succeeded" },
  { name: "invalid", checkpoint: 2, state: "quarantined" },
];

test.each(migrations)(
  "migration validates $name checkpoints without parsing input twice at the same boundary",
  async ({ checkpoint, state }) => {
    const runtime = createMockRuntime();
    const queue = createMockQueue();

    const previous = createShift({
      namespace: "migration-contract",
      runtime,
      queue,
      tasks: { work: task({ version: 1, input: z.number(), run: () => {} }) },
    });

    const queued = accepted(await previous.task("work").enqueue(7));

    await previous.dispose();

    let parsed = 0;
    let invoked = 0;

    const current = createShift({
      namespace: "migration-contract",
      runtime,
      queue,
      tasks: {
        work: task({
          version: 2,
          input: z.string().transform((value) => {
            parsed += 1;

            return Number.parseInt(value, 10);
          }),
          checkpoint: z
            .string()
            .transform((value) => Number.parseInt(value, 10)),
          migrations: {
            1: ({ input }) => ({ input: `${input}`, checkpoint }),
          },
          run: (input, context) => {
            invoked += 1;
            expect(input).toBe(7);
            expect(context.checkpoint).toBe(
              checkpoint === undefined ? undefined : 2,
            );
          },
        }),
      },
    });

    await current.run();
    expect(invoked).toBe(state === "succeeded" ? 1 : 0);
    expect(parsed).toBe(state === "succeeded" ? 2 : 1);
    expect(await current.task("work").job(queued.id).read()).toMatchObject({
      value: { state },
    });
    await current.dispose();
  },
);

test("capturing the retry policy makes a later change to the object irrelevant", async () => {
  const retry: RetryPolicy = { maxRetries: 1 };

  const jobs = createShift({
    namespace: "retry-callback",
    tasks: {
      work: task({
        version: 1,
        retry,
        run: () => {
          throw new Error("Retry me.");
        },
      }),
    },
  });

  retry.maxRetries = 0;

  const job = accepted(await jobs.task("work").enqueue());

  await jobs.run();
  expect(await job.read()).toMatchObject({
    value: { state: "queued", reason: "retry", counts: { failure: 1 } },
  });
  await jobs.dispose();
});
