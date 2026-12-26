/**
 * Payload-free signals about conditions Shift absorbed instead of throwing.
 *
 * - `INVALID_CHECKPOINT`: a handler saved a checkpoint that is not persistable
 * JSON, fails its schema or took too long to validate.
 * - `COMPLETION_UNCONFIRMED`: a settlement or checkpoint could not be confirmed
 * durable.
 * - `CONDITION_UNAVAILABLE`: network evidence could not be read, so gated work
 * stayed queued.
 * - `PROGRESS_UNCONFIRMED`: a best-effort progress write failed.
 * - `UNREADABLE_QUEUE_ROW`: storage holds a damaged or future-protocol row that
 * was skipped.
 * - `PHYSICAL_EXECUTION_UNRESOLVED`: application code outlived its opportunity
 * and still holds its slot.
 * - `NATIVE_RECONCILIATION_FAILED`: native scheduler registration could not be
 * reconciled.
 * - `FOREGROUND_FAILED`: a foreground run ended with an infrastructure failure.
 * - `EXECUTION_UNCONFIRMED`: an execution step failed in storage and was
 * abandoned.
 * - `NATIVE_SERVICE_FAILED`: a native callback ended with an infrastructure
 * failure.
 * - `NATIVE_EVENT_FAILED`: the operating system reported an error event for a
 * native callback.
 * - `NATIVE_EXPIRATION_UNAVAILABLE`: the native opportunity could not report
 * its expiration.
 * - `RETENTION_FAILED`: pruning the payloads of old settled jobs failed and
 * will be retried at the next start.
 *
 * @example
 * ```ts
 * jobs.diagnostics.subscribe(() => {
 *   const latest = jobs.diagnostics.get().at(-1);
 *
 *   if (latest?.code === "RETENTION_FAILED") {
 *     scheduleRetry();
 *   }
 * });
 * ```
 */
export type DiagnosticCode =
  | "INVALID_CHECKPOINT"
  | "COMPLETION_UNCONFIRMED"
  | "CONDITION_UNAVAILABLE"
  | "PROGRESS_UNCONFIRMED"
  | "UNREADABLE_QUEUE_ROW"
  | "PHYSICAL_EXECUTION_UNRESOLVED"
  | "NATIVE_RECONCILIATION_FAILED"
  | "FOREGROUND_FAILED"
  | "EXECUTION_UNCONFIRMED"
  | "NATIVE_SERVICE_FAILED"
  | "NATIVE_EVENT_FAILED"
  | "NATIVE_EXPIRATION_UNAVAILABLE"
  | "RETENTION_FAILED";
