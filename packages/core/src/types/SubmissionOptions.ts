import type { Duration } from "src/types/Duration";
import type { Priority } from "src/types/Priority";

/**
 * What `enqueue()` accepts besides the input. Every field is optional.
 *
 * @example
 * ```ts
 * await jobs.task("sync").enqueue(input, {
 *   request: { id: "sync-photos-2026-10-02" },
 *   timing: { delay: { seconds: 5 } },
 *   priority: 1,
 *   dedupe: { key: ["photos"], mode: "join-pending" },
 * });
 * ```
 */
export type SubmissionOptions = {
  /** The identity of this submission. Enqueueing again with the same id and options recovers the original job, and the same id with other options conflicts. Defaults to a fresh id. */
  request?: { id: string };
  /** The idempotency identity handlers see as `context.effect.key`, 1 to 1,024 characters. Defaults to the job's id. */
  effect?: { key: string };
  /** A second job with the same key and input joins the first instead of being created. `join-pending` joins until the first job is claimed, and `join-active` until it ends. */
  dedupe?: {
    key: Array<string | number | boolean | null>;
    mode: "join-pending" | "join-active";
  };
  /** When the job becomes eligible: after a relative `delay`, or at an absolute `notBefore`, never both. `expires` is the last admissible start, an absolute time in epoch milliseconds, not a completion deadline. */
  timing?: (
    | { delay?: Duration; notBefore?: never }
    | { notBefore: number; delay?: never }
  ) & { expires?: { at: number } };
  /** An integer from -5 to 5, default 0. Higher runs first. */
  priority?: Priority;
};
