/**
 * Every failure Shift reports. A misconfiguration throws, and a runtime
 * failure is returned as an answer carrying one of these codes.
 *
 * - `INVALID_CONFIGURATION`: an option or registry entry is wrong.
 * - `VALIDATION`: an input, query or option failed its contract.
 * - `DISPOSED`: the Shift instance or its storage was closed.
 * - `QUEUE_IO`: storage could not complete a command.
 * - `SUBMISSION_UNKNOWN`: a submission may have committed; retry it with the
 * same request id.
 * - `SUBMISSION_CONFLICT`: a request id was reused for a different submission.
 * - `DEDUPE_CONFLICT`: a dedupe key already refers to a different input.
 * - `CAPACITY`: the queue is full; accepted work is never evicted.
 * - `STALE_LEASE`: an execution lost its durable authority.
 * - `OWNER_CONFLICT`: the owner is missing, unexpected, paused or unknown, or
 * another generation is current.
 * - `OWNER_REVOKED`: the owner generation was revoked.
 * - `CANCELLED`: a `wait()` was cancelled by its signal; the job itself is
 * unchanged.
 * - `INTERRUPTED`: the execution opportunity ended.
 * - `TIMEOUT`: an operation exceeded its soft budget.
 * - `UNSUPPORTED_VERSION`: storage or protocol version is not supported.
 * - `UNAVAILABLE`: a native capability is not available.
 * - `TASK_MISMATCH`: a handle was used with a job of another task.
 * - `PROTOCOL`: a persisted record violated the queue protocol.
 *
 * @example
 * ```ts
 * if (error instanceof ShiftError && error.code === "CAPACITY") {
 *   showBackpressure();
 * }
 * ```
 */
export type ShiftErrorCode =
  | "INVALID_CONFIGURATION"
  | "VALIDATION"
  | "DISPOSED"
  | "QUEUE_IO"
  | "SUBMISSION_UNKNOWN"
  | "SUBMISSION_CONFLICT"
  | "DEDUPE_CONFLICT"
  | "CAPACITY"
  | "STALE_LEASE"
  | "OWNER_CONFLICT"
  | "OWNER_REVOKED"
  | "CANCELLED"
  | "INTERRUPTED"
  | "TIMEOUT"
  | "UNSUPPORTED_VERSION"
  | "UNAVAILABLE"
  | "TASK_MISMATCH"
  | "PROTOCOL";
