import { expectTypeOf } from "vitest";
import { z } from "zod";

import type { Duration } from "src/index";
import type { JobState } from "src/types/JobState";
import type { JobView } from "src/types/JobView";
import type { RetryPolicy } from "src/types/RetryPolicy";
import type { StandardSchema } from "src/types/StandardSchema";
import type { WaitResult } from "src/types/WaitResult";
import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { RetryableJobError } from "src/utils/RetryableJobError";
import { Shift } from "src/utils/Shift";
import { task } from "src/utils/task";

const jobs = new Shift({
  namespace: "option-types",
  runtime: createMockRuntime(),
  queue: createMockQueue(),
  tasks: {
    plain: task({ version: 1, run: () => {} }),
    defaulted: task({
      version: 1,
      input: z.string().default("fallback"),
      output: z.object({ status: z.literal("complete") }),
      run: () => ({ status: "complete" }),
    }),
    owned: task({
      version: 1,
      input: z.object({ account: z.string() }),
      owned: true,
      run: () => {},
    }),
    ownedBare: task({ version: 1, owned: true, run: () => {} }),
  },
});

const owner = jobs.owners.get({ key: ["account"], generation: "one" });

// Ownership is exclusive in both directions.
// @ts-expect-error an unowned task refuses an owner handle.
jobs.task("plain").enqueue({ owner });

// An owned task without input takes its options first, and they must carry the owner.
// @ts-expect-error the owner cannot be omitted when there is no input either.
jobs.task("ownedBare").enqueue();
// @ts-expect-error options without an owner are not enough.
jobs.task("ownedBare").enqueue({ priority: 1 });
jobs.task("ownedBare").enqueue({ owner });

const descriptor = { key: ["a"], generation: "g" };

// @ts-expect-error an owned task refuses a descriptor in place of a handle.
jobs.task("owned").enqueue({ account: "a" }, { owner: descriptor });
jobs.task("owned").enqueue({ account: "a" }, { owner });

// Submission options are closed and ranged.
// @ts-expect-error priority is a closed literal range.
jobs.task("plain").enqueue({ priority: 6 });
// @ts-expect-error priority is an integer literal.
jobs.task("plain").enqueue({ priority: 0.5 });

const nested = [{ id: 1 }];

// @ts-expect-error dedupe parts are scalars.
jobs.task("plain").enqueue({ dedupe: { key: nested, mode: "join-pending" } });
// @ts-expect-error dedupe modes are closed.
jobs.task("plain").enqueue({ dedupe: { key: ["a"], mode: "replace" } });
// @ts-expect-error exactOptionalPropertyTypes refuses an explicit undefined.
jobs.task("plain").enqueue({ priority: undefined });
jobs
  .task("plain")
  .enqueue({ timing: { notBefore: 1, expires: { at: 2 } }, priority: -5 });

// A whole-value default makes undefined a valid input, not an omitted one.
jobs.task("defaulted").enqueue(undefined);
// @ts-expect-error the input position is still required.
jobs.task("defaulted").enqueue();

// Queries expose only the public filters.
// @ts-expect-error unknown states are refused.
jobs.query({ states: ["bogus"] });
// @ts-expect-error payload is a pruning filter.
jobs.query({ payload: "pruned" });
// @ts-expect-error settled is a pruning filter.
jobs.query({ settled: { before: 1 } });
// @ts-expect-error order is closed.
jobs.query({ order: "random" });
// @ts-expect-error a task handle's query is bound to its task.
jobs.task("plain").query({ task: "other" });
// @ts-expect-error an owner filter takes key parts, not an encoded key.
jobs.query({ owner: { key: "v1:x", generation: "g" } });
jobs.query({ owner, states: ["queued", "running"], limit: 5, order: "oldest" });

// Task declarations refuse non-JSON schemas, wherever the non-JSON part sits.
// @ts-expect-error nested dates are not JSON input.
task({ version: 1, input: z.object({ when: z.date() }), run: () => {} });
// @ts-expect-error a Map is not JSON input.
task({ version: 1, input: z.map(z.string(), z.number()), run: () => {} });
// @ts-expect-error retry policy keys are closed.
task({ version: 1, retry: { maxAttempts: 3 }, run: () => {} });
// @ts-expect-error network constraints are closed.
task({ version: 1, constraints: { network: "wifi" }, run: () => {} });

const dated = () => ({ input: new Date(), checkpoint: undefined });

// @ts-expect-error migrations return JSON values.
task({ version: 2, migrations: { 1: dated }, run: () => {} });
// @ts-expect-error retryAfter is a Duration.
new RetryableJobError("busy", 5);

const plain = jobs.task("plain");
const seconds = 5;

export const accepted: Duration[] = [
  "250ms",
  "20s",
  "1.5h",
  "0s",
  `${seconds}s`,
];

// For TypeScript "20 " is a number, and so is -5. Shift refuses both when it runs.
export const letThrough: Duration[] = ["20 s", "-5s"];

// @ts-expect-error a word is no duration.
jobs.run({ budget: "soon" });
// @ts-expect-error a number has no unit.
jobs.run({ budget: 20 });
// @ts-expect-error a text without a unit is no duration.
jobs.run({ budget: "20" });
// @ts-expect-error there is no such unit.
jobs.run({ budget: "1w" });
// @ts-expect-error the object of units is gone.
jobs.run({ budget: { seconds: 20 } });
// @ts-expect-error the same holds for a delay,
plain.enqueue({ timing: { delay: { seconds: 5 } } });
// @ts-expect-error for a wait,
jobs.job("one").wait({ timeout: 5000 });
// @ts-expect-error for the timeout of a task,
task({ timeout: "2 minutes", run: () => {} });
// @ts-expect-error for a continuation,
task({ run: (_input, context) => context.yield({ delay: 1000 }) });

export const policy: RetryPolicy = {
  maxRetries: 1,
  // @ts-expect-error and for a backoff.
  backoff: { initial: "5", max: "5m", jitter: "none" },
};

// A hand-written Standard Schema is accepted when its input is JSON and refused when it is not.
const dateSchema: StandardSchema<Date, string> = {
  "~standard": {
    version: 1,
    vendor: "contracts",
    validate: () => ({ value: "" }),
  },
};

// @ts-expect-error input must be JSON even for a hand-written schema.
task({ version: 1, input: dateSchema, run: () => {} });

const versionTwo = {
  "~standard": {
    version: 2,
    vendor: "contracts",
    validate: () => ({ value: "" }),
  },
};

// @ts-expect-error only Standard Schema version 1 is a task schema.
task({ version: 1, input: versionTwo, run: () => {} });

// wait() never resolves while loading, uninitialized or disposed, and a ready
// answer carries only a view that ended, was quarantined or is incompatible.
expectTypeOf<WaitResult<JobView>["status"]>().toEqualTypeOf<
  "ready" | "missing" | "error"
>();

export const checkWait = async () => {
  const waited = await jobs.task("defaulted").job("one").wait();

  if (waited.status !== "ready") {
    return;
  }

  if (waited.value.payload === "incompatible") {
    // An incompatible payload is reported whatever its state.
    expectTypeOf(waited.value.state).toEqualTypeOf<JobState>();

    return;
  }

  expectTypeOf(waited.value.state).toEqualTypeOf<
    "succeeded" | "failed" | "cancelled" | "expired" | "quarantined"
  >();

  if (
    waited.value.payload === "available" &&
    waited.value.state === "succeeded"
  ) {
    expectTypeOf(waited.value.output).toEqualTypeOf<{ status: "complete" }>();
  }
};
