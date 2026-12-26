import { expect, test } from "vitest";
import { z } from "zod";

import type { NetworkProvider } from "src/types/NetworkProvider";
import { accepted } from "src/mock/accepted";
import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { createMockScheduler } from "src/mock/createMockScheduler";
import { toMilliseconds } from "src/utils/internal/options/toMilliseconds";
import { RetryableJobError } from "src/utils/RetryableJobError";
import { createShift } from "src/utils/Shift.fixture";
import { ShiftError } from "src/utils/ShiftError";
import { task } from "src/utils/task";

type Evidence = Awaited<ReturnType<NetworkProvider["read"]>>;

const stored = async (
  queue: ReturnType<typeof createMockQueue>,
  namespace: string,
  id: string,
) => {
  const session = await queue.open({
    namespace,
    configuration: {
      concurrency: 1,
      capacity: 10_000,
      installation: null,
      requireBinding: false,
    },
  });

  return session.readJob(id);
};

test("a run drains nine jobs because the eighth claim takes the oldest-first refresh", async () => {
  const jobs = createShift({
    namespace: "fairness-run",
    tasks: { work: task({ run: () => {} }) },
  });

  for (let index = 0; index < 9; index += 1) {
    accepted(await jobs.task("work").enqueue());
  }

  expect(await jobs.run()).toMatchObject({ succeeded: 9, remaining: 0 });
  await jobs.dispose();
});

test("an unrunnable oldest job does not hide runnable work on the refresh turn", async () => {
  const evidence: Evidence = { online: false, unmetered: false };

  const jobs = createShift({
    namespace: "refresh-prefix",
    network: { read: async () => evidence, subscribe: () => () => {} },
    tasks: {
      plain: task({ run: () => {} }),
      online: task({ constraints: { network: "online" }, run: () => {} }),
    },
  });

  for (let index = 0; index < 7; index += 1) {
    accepted(await jobs.task("plain").enqueue());
  }

  expect((await jobs.run()).succeeded).toBe(7);
  accepted(await jobs.task("online").enqueue());
  accepted(await jobs.task("plain").enqueue());
  expect((await jobs.run()).succeeded).toBe(1);
  await jobs.dispose();
});

test("an interruption before the handler starts blames nobody", async () => {
  const runtime = createMockRuntime();
  let stall = false;

  // Validation passes at enqueue and then never answers, so preparing the claimed job stalls.
  const stalled = z.number().refine(() => {
    if (stall) {
      return new Promise<boolean>(() => {});
    }

    return true;
  });

  const queue = createMockQueue();

  const jobs = createShift({
    namespace: "prepare-timeout",
    runtime,
    queue,
    tasks: { work: task({ input: stalled, run: () => {} }) },
  });

  const job = accepted(await jobs.task("work").enqueue(1));

  stall = true;

  const run = jobs.run();

  // The handler's budget timer and the validation timer are both armed once the chain settles.
  while (runtime.pendingTimers() < 2) {
    await runtime.flush();
  }

  await runtime.advance(5001);
  expect((await run).interrupted).toBe(1);
  expect(await stored(queue, "prepare-timeout", job.id)).toMatchObject({
    lifecycle: { state: "queued" },
    counts: { execution: 0, noProgress: 0, interruption: 1 },
  });
  await jobs.dispose();
});

test("a retry-after shorter than the backoff never shortens it", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "short-hint",
    runtime,
    tasks: {
      limited: task({
        retry: {
          maxRetries: 2,
          backoff: {
            initial: { seconds: 10 },
            max: { seconds: 10 },
            jitter: "none",
          },
        },
        run: () => {
          throw new RetryableJobError("slow down", { seconds: 2 });
        },
      }),
    },
  });

  const job = accepted(await jobs.task("limited").enqueue());
  const failedAt = runtime.now();

  await jobs.run();
  expect(await job.read()).toMatchObject({
    value: { timestamps: { eligible: failedAt + 10_000 } },
  });
  await jobs.dispose();
});

test("a retry policy without a backoff uses five seconds, doubling to a five minute cap, with full jitter", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "default-backoff",
    runtime,
    tasks: {
      flaky: task({
        retry: { maxRetries: 8 },
        run: () => {
          throw new Error("unavailable");
        },
      }),
    },
  });

  const job = accepted(await jobs.task("flaky").enqueue());

  // The mock runtime draws 0.5 of each ceiling: 5, 10, 20, 40, 80, 160 and then the 300 second cap.
  for (const delay of [2500, 5000, 10_000, 20_000, 40_000, 80_000, 150_000]) {
    const failedAt = runtime.now();

    await jobs.run();
    expect(await job.read()).toMatchObject({
      value: { timestamps: { eligible: failedAt + delay } },
    });
    await runtime.advance(delay);
  }

  await jobs.dispose();
});

test("a yield delay is read as a duration and floored at one second", async () => {
  const runtime = createMockRuntime();
  let delay = { seconds: 5 };

  const jobs = createShift({
    namespace: "yield-delay",
    runtime,
    tasks: {
      work: task({
        run: (_input, context) => context.yield({ delay }),
      }),
    },
  });

  const job = accepted(await jobs.task("work").enqueue());
  const first = runtime.now();

  await jobs.run();
  expect(await job.read()).toMatchObject({
    value: { timestamps: { eligible: first + 5000 } },
  });
  await runtime.advance(5000);
  delay = { seconds: 0 };

  const second = runtime.now();

  await jobs.run();
  expect(await job.read()).toMatchObject({
    value: { timestamps: { eligible: second + 1000 } },
  });
  await jobs.dispose();
});

test("limits default to one concurrent job and ten thousand queued jobs", async () => {
  const memory = createMockQueue();
  let seen: Parameters<typeof memory.open>[0] | null = null;

  const jobs = createShift({
    namespace: "defaults",
    queue: {
      ...memory,
      open: (request) => {
        seen = request;

        return memory.open(request);
      },
    },
    tasks: {},
  });

  await jobs.ready();
  expect(seen).toMatchObject({
    configuration: {
      concurrency: 1,
      capacity: 10_000,
      installation: null,
      requireBinding: false,
    },
  });
  await jobs.dispose();
});

test("run budgets accept three and sixty seconds and refuse anything outside them", async () => {
  const jobs = createShift({
    namespace: "budgets",
    tasks: {},
  });

  await expect(
    jobs.run({ budget: { milliseconds: 2999 } }),
  ).rejects.toMatchObject({ code: "INVALID_CONFIGURATION" });
  await expect(
    jobs.run({ budget: { milliseconds: 60_001 } }),
  ).rejects.toMatchObject({ code: "INVALID_CONFIGURATION" });
  await expect(jobs.run({ budget: { seconds: 3 } })).resolves.toMatchObject({
    started: 0,
  });
  await expect(jobs.run({ budget: { seconds: 60 } })).resolves.toMatchObject({
    started: 0,
  });
  await jobs.dispose();
});

test("a report counts the work that remains", async () => {
  const jobs = createShift({
    namespace: "remaining",
    tasks: { work: task({ run: () => {} }) },
  });

  accepted(await jobs.task("work").enqueue());
  accepted(
    await jobs.task("work").enqueue({ timing: { delay: { hours: 1 } } }),
  );
  expect(await jobs.run()).toMatchObject({ succeeded: 1, remaining: 1 });
  await jobs.dispose();
});

test("a task sees only the context members its declaration earns, and the context is frozen", async () => {
  const seen: Array<{ keys: string[]; frozen: boolean }> = [];

  const jobs = createShift({
    namespace: "context-shape",
    tasks: {
      plain: task({
        run: (_input, context) => {
          seen.push({
            keys: Object.keys(context).sort(),
            frozen: Object.isFrozen(context),
          });
        },
      }),
      stateful: task({
        checkpoint: z.number(),
        run: (_input, context) => {
          seen.push({
            keys: Object.keys(context).sort(),
            frozen: Object.isFrozen(context),
          });
        },
      }),
    },
  });

  accepted(await jobs.task("plain").enqueue());
  accepted(await jobs.task("stateful").enqueue());
  await jobs.run();
  await jobs.run();

  const base = [
    "assertCurrent",
    "defer",
    "effect",
    "job",
    "reportProgress",
    "shouldYield",
    "signal",
    "yield",
  ];

  expect(seen).toEqual([
    { keys: base, frozen: true },
    { keys: [...base, "checkpoint", "saveCheckpoint"].sort(), frozen: true },
  ]);
  await jobs.dispose();
});

test("a start deadline that passes while the invocation is authorized stops the handler before it runs", async () => {
  const runtime = createMockRuntime();
  const memory = createMockQueue();
  let calls = 0;

  const jobs = createShift({
    namespace: "late-entry",
    runtime,
    queue: {
      ...memory,
      open: async (request) => {
        const session = await memory.open(request);
        const authorize = session.authorizeInvocation;

        session.authorizeInvocation = async (command) => {
          const result = await authorize(command);

          await runtime.advance(2000);

          return result;
        };

        return session;
      },
    },
    tasks: {
      work: task({
        run: () => {
          calls += 1;
        },
      }),
    },
  });

  const job = accepted(
    await jobs
      .task("work")
      .enqueue({ timing: { expires: { at: runtime.now() + 1000 } } }),
  );

  await jobs.run();
  expect(calls).toBe(0);
  expect(await job.read()).toMatchObject({
    value: { state: "queued", counts: { noProgress: 0 } },
  });
  await jobs.dispose();
});

test("a heartbeat that finds the lease replaced aborts the handler", async () => {
  const runtime = createMockRuntime();
  const memory = createMockQueue();
  let aborted = false;

  let finish = () => {};

  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });

  const jobs = createShift({
    namespace: "heartbeat-stale",
    runtime,
    queue: {
      ...memory,
      open: async (request) => {
        const session = await memory.open(request);

        session.renew = async () => ({ status: "stale", reason: "replaced" });

        return session;
      },
    },
    tasks: {
      work: task({
        run: (_input, context) => {
          context.signal.addEventListener("abort", () => {
            aborted = true;
          });

          return pending;
        },
      }),
    },
  });

  accepted(await jobs.task("work").enqueue());

  const run = jobs.run({ budget: { seconds: 30 } });

  await runtime.advance(15_001);
  expect(aborted).toBe(true);
  finish();
  await run;
  await jobs.dispose();
});

test("background control without a scheduler reports UNAVAILABLE", async () => {
  const jobs = createShift({
    namespace: "bare-background",
    tasks: {},
  });

  expect(() => jobs.background.define()).toThrow(
    expect.objectContaining({ code: "UNAVAILABLE" }),
  );
  await expect(jobs.background.enable()).rejects.toMatchObject({
    code: "UNAVAILABLE",
  });
  await expect(jobs.background.disable()).rejects.toMatchObject({
    code: "UNAVAILABLE",
  });
  await jobs.dispose();
});

test("a duration refuses a negative unit even when the sum is positive", () => {
  expect(() => toMilliseconds({ minutes: 1, seconds: -30 })).toThrow(
    expect.objectContaining({ code: "INVALID_CONFIGURATION" }),
  );
});

test("persisted input that no longer validates is quarantined as INVALID_INPUT", async () => {
  const runtime = createMockRuntime();
  const queue = createMockQueue();

  const old = createShift({
    namespace: "invalid-input",
    runtime,
    queue,
    tasks: { work: task({ input: z.number(), run: () => {} }) },
  });

  const job = accepted(await old.task("work").enqueue(1));

  await old.dispose();

  const current = createShift({
    namespace: "invalid-input",
    runtime,
    queue,
    tasks: { work: task({ input: z.string(), run: () => {} }) },
  });

  expect((await current.run()).quarantined).toBe(1);
  expect(await stored(queue, "invalid-input", job.id)).toMatchObject({
    lifecycle: { state: "quarantined", error: { code: "INVALID_INPUT" } },
  });
  await current.dispose();
});

test("a validation failure after the opportunity ended interrupts instead of quarantining", async () => {
  const runtime = createMockRuntime();
  const controller = new AbortController();
  let calls = 0;

  // The first validation accepts the enqueue; the second ends the opportunity and then fails.
  const input = z.number().refine(() => {
    calls += 1;

    if (calls === 1) {
      return true;
    }

    controller.abort();

    return false;
  });

  const queue = createMockQueue();

  const jobs = createShift({
    namespace: "late-invalid",
    runtime,
    queue,
    tasks: { work: task({ input, run: () => {} }) },
  });

  const job = accepted(await jobs.task("work").enqueue(1));

  await jobs.run({ signal: controller.signal });
  expect(await stored(queue, "late-invalid", job.id)).toMatchObject({
    lifecycle: { state: "queued" },
    counts: { noProgress: 0, interruption: 1 },
  });
  await jobs.dispose();
});

test("changing limits on reopen keeps the stored installation binding", async () => {
  const queue = createMockQueue();

  const binding = {
    concurrency: 1,
    capacity: 10,
    installation: null,
    requireBinding: true,
  };

  const first = await queue.open({
    namespace: "binding",
    configuration: binding,
  });

  await first.verifyInstallation("install-a");
  await first.close();

  const second = await queue.open({
    namespace: "binding",
    configuration: { ...binding, concurrency: 3, capacity: 7 },
  });

  expect((await second.readNamespace()).configuration).toEqual({
    concurrency: 3,
    capacity: 7,
    installation: "install-a",
    requireBinding: true,
  });
  await second.close();
});

const diagnosticCodes = (jobs: {
  diagnostics: { get: () => Array<{ code: string }> };
}) => jobs.diagnostics.get().map((event) => event.code);

test("a progress write that fails is reported as PROGRESS_UNCONFIRMED and never fails the job", async () => {
  const runtime = createMockRuntime();
  const memory = createMockQueue();

  const jobs = createShift({
    namespace: "progress-failure",
    runtime,
    queue: {
      ...memory,
      open: async (request) => {
        const session = await memory.open(request);

        session.progress = async () => {
          throw new ShiftError({
            code: "QUEUE_IO",
            message: "Injected progress failure.",
          });
        };

        return session;
      },
    },
    tasks: {
      work: task({
        run: (_input, context) => {
          context.reportProgress({ completed: 1, total: 2 });
        },
      }),
    },
  });

  const job = accepted(await jobs.task("work").enqueue());

  expect((await jobs.run()).succeeded).toBe(1);
  expect(diagnosticCodes(jobs)).toContain("PROGRESS_UNCONFIRMED");
  expect(await job.read()).toMatchObject({ value: { state: "succeeded" } });
  await jobs.dispose();
});

test("a claim that fails in storage abandons the step and reports EXECUTION_UNCONFIRMED", async () => {
  const memory = createMockQueue();

  const jobs = createShift({
    namespace: "claim-failure",
    queue: {
      ...memory,
      open: async (request) => {
        const session = await memory.open(request);

        session.claim = async () => {
          throw new ShiftError({
            code: "QUEUE_IO",
            message: "Injected claim failure.",
          });
        };

        return session;
      },
    },
    tasks: { work: task({ run: () => {} }) },
  });

  accepted(await jobs.task("work").enqueue());
  expect(await jobs.run()).toMatchObject({
    started: 0,
    infrastructure: 1,
    remaining: 1,
  });
  expect(diagnosticCodes(jobs)).toContain("EXECUTION_UNCONFIRMED");
  await jobs.dispose();
});

test("a foreground run that ends in an infrastructure failure reports FOREGROUND_FAILED", async () => {
  const runtime = createMockRuntime();
  const memory = createMockQueue();

  const jobs = createShift({
    namespace: "foreground-failure",
    runtime,
    queue: {
      ...memory,
      open: async (request) => {
        const session = await memory.open(request);

        session.recover = async () => {
          throw new ShiftError({
            code: "QUEUE_IO",
            message: "Injected recovery failure.",
          });
        };

        return session;
      },
    },
    tasks: { work: task({ run: () => {} }) },
  });

  await jobs.start();
  await runtime.flush();
  expect(diagnosticCodes(jobs)).toContain("FOREGROUND_FAILED");
  await jobs.stop();
  await jobs.dispose();
});

test("a retention sweep that fails is reported as RETENTION_FAILED and does not stop the start", async () => {
  const runtime = createMockRuntime();
  const memory = createMockQueue();

  const jobs = createShift({
    namespace: "retention-failure",
    runtime,
    queue: {
      ...memory,
      open: async (request) => {
        const session = await memory.open(request);

        session.prune = async () => {
          throw new ShiftError({
            code: "QUEUE_IO",
            message: "Injected prune failure.",
          });
        };

        return session;
      },
    },
    retention: { payload: { hours: 1 } },
    tasks: { work: task({ run: () => {} }) },
  });

  await jobs.start();
  await runtime.flush();
  expect(diagnosticCodes(jobs)).toContain("RETENTION_FAILED");
  await jobs.stop();
  await jobs.dispose();
});

test("a native registration that throws is reported as NATIVE_RECONCILIATION_FAILED and observed as unknown", async () => {
  const scheduler = createMockScheduler();

  const jobs = createShift({
    namespace: "reconcile-failure",
    scheduler: {
      ...scheduler,
      define: (host) => ({
        ...scheduler.define(host),
        reconcile: async () => {
          throw new Error("native failure");
        },
      }),
    },
    tasks: {},
  });

  jobs.background.define();

  const report = await jobs.background.enable();

  expect(report).toMatchObject({
    status: "ready",
    observed: {
      registered: "unknown",
      issues: ["NATIVE_RECONCILIATION_FAILED"],
    },
  });
  expect(diagnosticCodes(jobs)).toContain("NATIVE_RECONCILIATION_FAILED");
  await jobs.dispose();
});

test("assertCurrent rejects with STALE_LEASE and aborts the handler once authority is gone", async () => {
  const runtime = createMockRuntime();
  const memory = createMockQueue();
  let outcome: { code: string; aborted: boolean } | null = null;

  const jobs = createShift({
    namespace: "assert-current",
    runtime,
    queue: {
      ...memory,
      open: async (request) => {
        const session = await memory.open(request);

        session.assertCurrent = async () => ({
          status: "stale",
          reason: "replaced",
        });

        return session;
      },
    },
    tasks: {
      work: task({
        run: async (_input, context) => {
          try {
            await context.assertCurrent();
          } catch (error) {
            if (error instanceof ShiftError) {
              outcome = { code: error.code, aborted: context.signal.aborted };
            }
          }
        },
      }),
    },
  });

  accepted(await jobs.task("work").enqueue());
  await jobs.run();
  expect(outcome).toEqual({ code: "STALE_LEASE", aborted: true });
  await jobs.dispose();
});

test("a checkpoint that is not persistable JSON quarantines the job with INVALID_CHECKPOINT", async () => {
  const queue = createMockQueue();

  const jobs = createShift({
    namespace: "unpersistable",
    queue,
    tasks: {
      work: task({
        checkpoint: z.object({ value: z.string() }),
        run: async (_input, context) => {
          await context
            // @ts-expect-error a bigint is not JSON.
            .saveCheckpoint({ value: 1n })
            .catch(() => {});
        },
      }),
    },
  });

  const job = accepted(await jobs.task("work").enqueue());

  expect((await jobs.run()).quarantined).toBe(1);
  expect(diagnosticCodes(jobs)).toContain("INVALID_CHECKPOINT");
  expect(await stored(queue, "unpersistable", job.id)).toMatchObject({
    lifecycle: { state: "quarantined", error: { code: "INVALID_CHECKPOINT" } },
  });
  await jobs.dispose();
});

test("an app that returns to the foreground nudges the queue at once", async () => {
  const runtime = createMockRuntime();
  let calls = 0;

  const jobs = createShift({
    namespace: "foreground-nudge",
    runtime,
    tasks: {
      work: task({
        run: () => {
          calls += 1;
        },
      }),
    },
  });

  await jobs.start();
  runtime.setAppState("background");
  accepted(await jobs.task("work").enqueue());
  await runtime.flush();
  expect(calls).toBe(0);
  runtime.setAppState("active");
  await runtime.flush();
  expect(calls).toBe(1);
  await jobs.stop();
  await jobs.dispose();
});
