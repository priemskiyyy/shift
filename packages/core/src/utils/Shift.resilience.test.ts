import { expect, test } from "vitest";
import { z } from "zod";

import { accepted } from "src/mock/accepted";
import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { createNetwork } from "src/utils/network.fixture";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

test("a quarantined INVALID_INPUT job stays readable and does not poison query pages", async () => {
  const runtime = createMockRuntime();
  const queue = createMockQueue();

  const old = createShift({
    namespace: "drift",
    runtime,
    queue,
    tasks: { work: task({ input: z.number(), run: () => {} }) },
  });

  const drifted = accepted(await old.task("work").enqueue(1));

  await old.dispose();

  const current = createShift({
    namespace: "drift",
    runtime,
    queue,
    tasks: { work: task({ input: z.string(), run: () => {} }) },
  });

  const healthy = accepted(await current.task("work").enqueue("ok"));

  expect((await current.run()).quarantined).toBe(1);

  const single = await current.job(drifted.id).read();

  expect(single).toMatchObject({
    status: "ready",
    value: { state: "quarantined", error: { code: "INVALID_INPUT" } },
  });

  const page = await current.query().read();

  expect(page.status).toBe("ready");

  if (page.status === "ready") {
    expect(page.value.items.map((item) => item.id).sort()).toEqual(
      [drifted.id, healthy.id].sort(),
    );
  }

  await current.dispose();
});

test("an extreme enqueue delay is rejected as VALIDATION, not PROTOCOL", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "extreme-delay",
    runtime,
    tasks: { work: task({ run: () => {} }) },
  });

  const result = await jobs
    .task("work")
    .enqueue({ timing: { delay: { milliseconds: Number.MAX_SAFE_INTEGER } } });

  expect(result.status).toBe("rejected");

  if (result.status === "rejected") {
    expect(result.error.code).toBe("VALIDATION");
  }

  await jobs.dispose();
});

test("a source that never opens does not starve runnable work behind gated jobs", async () => {
  const runtime = createMockRuntime();
  let ran = 0;

  const jobs = createShift({
    namespace: "hanging-network",
    runtime,
    network: createNetwork({ open: "held" }).network,
    tasks: {
      gated: task({ constraints: { network: "online" }, run: () => {} }),
      plain: task({
        run: () => {
          ran += 1;
        },
      }),
    },
  });

  for (let index = 0; index < 25; index += 1) {
    accepted(await jobs.task("gated").enqueue());
  }

  accepted(await jobs.task("plain").enqueue());

  const run = jobs.run();

  // Only the first gated job waits for the read to time out; the rest skip it.
  await runtime.advance(1000);

  const report = await run;

  expect(ran).toBe(1);
  expect(report.started).toBe(1);
  await jobs.dispose();
});

test("an opportunity ending during checkpoint validation still settles the job as interrupted", async () => {
  const runtime = createMockRuntime();
  const queue = createMockQueue();

  let release = () => {};

  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });

  const jobs = createShift({
    namespace: "checkpoint-abort",
    runtime,
    queue,
    tasks: {
      work: task({
        checkpoint: z.number().refine(async () => {
          await gate;

          return true;
        }),
        run: async (_input, context) => {
          await context.saveCheckpoint(1);
        },
      }),
    },
  });

  const job = accepted(await jobs.task("work").enqueue());
  const controller = new AbortController();
  const run = jobs.run({ signal: controller.signal });

  await runtime.flush();
  controller.abort();
  release();
  await run;
  await runtime.flush();

  expect(await job.read()).toMatchObject({
    value: {
      state: "queued",
      reason: "interruption-recovery",
      counts: { noProgress: 0 },
    },
  });
  await jobs.dispose();
});

test("a join-active job that was migrated can still be joined with the migrated input", async () => {
  const runtime = createMockRuntime();
  const queue = createMockQueue();

  const dedupe: { key: string[]; mode: "join-active" } = {
    key: ["k"],
    mode: "join-active",
  };

  const v1 = createShift({
    namespace: "dedupe-migrate",
    runtime,
    queue,
    tasks: {
      work: task({
        version: 1,
        input: z.object({ a: z.string() }),
        run: () => {},
      }),
    },
  });

  const first = accepted(await v1.task("work").enqueue({ a: "x" }, { dedupe }));

  await v1.dispose();

  const previous = z.object({ a: z.string() });

  const v2 = createShift({
    namespace: "dedupe-migrate",
    runtime,
    queue,
    tasks: {
      work: task({
        version: 2,
        input: z.object({ a: z.string(), b: z.number() }),
        migrations: {
          1: ({ input }) => ({
            input: { ...previous.parse(input), b: 1 },
            checkpoint: undefined,
          }),
        },
        run: (_input, context) => context.defer({ reason: "later" }),
      }),
    },
  });

  expect((await v2.run()).deferred).toBe(1);

  const again = await v2.task("work").enqueue({ a: "x", b: 1 }, { dedupe });

  expect(again.status).toBe("accepted");

  if (again.status === "accepted") {
    expect(again.job.id).toBe(first.id);
  }

  await v2.dispose();
});

test("a start deadline that is not after the job becomes eligible is refused instead of expiring it at once", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "relative-deadline",
    runtime,
    tasks: { work: task({ run: () => {} }) },
  });

  // A relative interval where an absolute time belongs is a date long ago.
  const relative = await jobs
    .task("work")
    .enqueue({ timing: { expires: { at: 60_000 } } });

  const beforeDelay = await jobs.task("work").enqueue({
    timing: {
      delay: { hours: 2 },
      expires: { at: runtime.now() + 3_600_000 },
    },
  });

  const fine = await jobs
    .task("work")
    .enqueue({ timing: { expires: { at: runtime.now() + 3_600_000 } } });

  expect(relative).toMatchObject({
    status: "rejected",
    error: { code: "VALIDATION" },
  });
  expect(beforeDelay).toMatchObject({
    status: "rejected",
    error: { code: "VALIDATION" },
  });
  expect(fine.status).toBe("accepted");
  await jobs.dispose();
});

test("an owner key of anything but scalars is refused before a row is written", async () => {
  const jobs = createShift({
    namespace: "owner-key",
    tasks: {},
  });

  await expect(
    // @ts-expect-error a key part is a string, number, boolean or null.
    jobs.owners.activate({ key: [{ team: "a" }], generation: "g1" }),
  ).rejects.toMatchObject({ code: "VALIDATION" });
  await expect(
    jobs.owners.get({ key: ["crew", "ada"], generation: "g1" }).read(),
  ).resolves.toMatchObject({ status: "missing" });
  await jobs.dispose();
});

test("a key chosen by the caller cannot stretch an error message", async () => {
  const jobs = createShift({
    namespace: "long-key",
    tasks: {
      work: task({
        input: z.strictObject({ name: z.string() }),
        run: () => {},
      }),
    },
  });

  const input: Record<string, number | string> = { name: "a" };

  input["k".repeat(100_000)] = 1;

  const result = await jobs
    .task("work")
    // @ts-expect-error a key the schema does not know exists only at run time.
    .enqueue(input);

  expect(result.status).toBe("rejected");

  if (result.status === "rejected") {
    expect(result.error.message.length).toBeLessThan(300);
  }

  await jobs.dispose();
});

test("a runtime that returns an unusable random ID gets an answer, not a raw validation error", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "bad-uuid",
    runtime: { ...runtime, randomUUID: () => "" },
    tasks: { work: task({ run: () => {} }) },
  });

  const result = await jobs.task("work").enqueue();

  expect(result).toMatchObject({
    status: "rejected",
    error: { code: "INVALID_CONFIGURATION" },
  });
  await jobs.dispose();
});
