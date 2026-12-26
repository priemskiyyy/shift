import type { StoredJob } from "src/types/StoredJob";

/**
 * The answer to a queue command: applied with the new job, `stale` when what
 * the caller saw has changed, or `blocked` when the command cannot run now.
 * `persistence` is the one reason the queue never returns: the caller could not
 * confirm the command reached storage.
 *
 * @example
 * ```ts
 * const result = await session.settle({ lease, at, outcome });
 *
 * if (result.status === "stale" && result.reason === "replaced") {
 *   return;
 * }
 * ```
 */
export type MutationResult<TJob extends StoredJob = StoredJob> =
  | { status: "applied"; job: TJob }
  | {
      status: "stale";
      reason:
        | "missing"
        | "revision"
        | "identity"
        | "settled"
        | "replaced"
        | "expired"
        | "payload"
        | "cancelled"
        | "owner-inactive"
        | "owner-changed"
        | "scheduling-disabled"
        | "persistence";
    }
  | {
      status: "blocked";
      reason:
        | "compatibility"
        | "state"
        | "payload"
        | "delayed"
        | "expired"
        | "fairness-refresh"
        | "scheduling-disabled"
        | "installation-unverified"
        | "owner-revoked"
        | "owner-inactive"
        | "namespace-concurrency";
    };
