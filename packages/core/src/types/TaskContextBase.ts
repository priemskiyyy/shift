import type { Duration } from "src/types/Duration";
import type { JobProgress } from "src/types/JobProgress";
import type { TaskContinuation } from "src/utils/internal/tasks/TaskContinuation";

/**
 * Execution authority and continuation tools.
 *
 * @example
 * ```ts
 * await context.assertCurrent();
 * ```
 */
export type TaskContextBase = {
  /** The job being run. */
  job: { id: string };
  /** Aborts when the opportunity ends, the soft timeout passes, the lease is lost or a cancellation of this job is noticed. Pass it to the requests the handler makes. */
  signal: AbortSignal;
  /** A stable idempotency identity: `key` is the job's effect key, and `derive(parts)` makes a stable key for one step of the work. */
  effect: {
    key: string;
    derive: (parts: Array<string | number | boolean | null>) => string;
  };
  /** Re-reads the durable lease, owner and cancellation. Rejects with `INTERRUPTED` or `STALE_LEASE` when the execution is no longer current. */
  assertCurrent: () => Promise<void>;
  /** True once `signal` aborted or about three seconds of the opportunity's budget remain. */
  shouldYield: () => boolean;
  /** Best-effort telemetry, written at most once a second. An invalid report is dropped, and it is never a resume cursor. */
  reportProgress: (progress: JobProgress) => void;
  /** Return it to queue another slice without a failure. The default delay is one second. */
  yield: (options?: { delay?: Duration }) => TaskContinuation;
  /** Return it to record a blocker until `until`, in epoch milliseconds, which defaults to 30 seconds from now. */
  defer: (options: { reason: string; until?: number }) => TaskContinuation;
};
