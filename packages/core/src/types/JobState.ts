import type { StoredJob } from "src/types/StoredJob";

/**
 * Where a job is in its lifecycle: queued, blocked, running, quarantined, or
 * one of the settled states `succeeded`, `failed`, `cancelled` and `expired`.
 *
 * @example
 * ```ts
 * const settled: JobState[] = [
 *   "succeeded",
 *   "failed",
 *   "cancelled",
 *   "expired",
 * ];
 * ```
 */
export type JobState = StoredJob["lifecycle"]["state"];
