import type { Observed } from "src/types/Observed";

/**
 * What `wait()` resolves with: a job that is done, quarantined or incompatible,
 * or a missing job or a read error. It never resolves while there is nothing to
 * report. `TReady` is the subset of views a ready answer can carry; a read
 * error still reports whatever view came before it.
 *
 * @example
 * ```ts
 * const result = await job.wait({ timeout: { seconds: 30 } });
 * ```
 */
export type WaitResult<TValue, TReady extends TValue = TValue> =
  | { status: "ready"; value: TReady }
  | Exclude<
      Observed<TValue>,
      { status: "uninitialized" | "loading" | "disposed" | "ready" }
    >;
