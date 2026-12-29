import type { Duration } from "@priemskiyyy/noon";

import type { Migration } from "src/types/Migration";
import type { RetryPolicy } from "src/types/RetryPolicy";
import type { SchemaOutput } from "src/types/SchemaOutput";
import type { TaskContext } from "src/types/TaskContext";
import type { TaskResult } from "src/types/TaskResult";
import type { TaskSchema } from "src/types/TaskSchema";

/**
 * Versioned task code and immutable policy; the registry key is the task
 * identity.
 *
 * @example
 * ```ts
 * task({ run: async () => {} });
 * ```
 */
export type TaskOptions<
  TInput extends TaskSchema | undefined,
  TOutput extends TaskSchema | undefined,
  TCheckpoint extends TaskSchema | undefined,
  TOwned extends boolean,
  TResult extends TaskResult<TOutput> = TaskResult<TOutput>,
> = {
  /** The version of the stored input and checkpoint shape, a positive integer, default 1. Raise it with a `migrations` entry for the older version. */
  version?: number;
  /** A Standard Schema for the input. Without one the task takes none. */
  input?: TInput;
  /** A Standard Schema for the value `run` returns. Without one the task returns nothing. */
  output?: TOutput;
  /** A Standard Schema for the progress `saveCheckpoint` stores. Declaring it adds `checkpoint` and `saveCheckpoint` to the context. */
  checkpoint?: TCheckpoint;
  /** Owner-scoped work: `enqueue` requires an owner handle, and the handler reads it as `context.owner`. Write the literal `true`: the type cannot follow a value that is only known at runtime. */
  owned?: boolean extends TOwned ? "owned must be the literal true" : TOwned;
  /** Retries and backoff for a failed run. Without it the first error fails the job. */
  retry?: RetryPolicy;
  /** `network` keeps the job queued until the `network` provider reports that link. It needs the `network` option of `new Shift()`. */
  constraints?: {
    network: "online" | "unmetered";
  };
  /** A soft limit on one run: the signal aborts when it passes, and a handler that ignores it keeps its slot until it returns. */
  timeout?: Duration;
  /** Upgrades from older versions, keyed by the version each one upgrades: from 1 up to the version before this one. */
  migrations?: Record<number, Migration>;
  /** The work. Return a value for the `output` schema, `context.yield()` or `context.defer()`; throw to fail, or throw `PermanentJobError` to fail without retry. */
  run: (
    input: SchemaOutput<NoInfer<TInput>>,
    context: TaskContext<NoInfer<TCheckpoint>, NoInfer<TOwned>>,
  ) => TResult | Promise<TResult>;
} & (TInput extends TaskSchema ? { input: TInput } : { input?: never }) &
  (TOutput extends TaskSchema ? { output: TOutput } : { output?: never }) &
  (TCheckpoint extends TaskSchema
    ? { checkpoint: TCheckpoint }
    : { checkpoint?: never });
