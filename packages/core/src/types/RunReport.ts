/**
 * What one opportunity did, counted by outcome.
 *
 * @example
 * ```ts
 * const report = await jobs.run({ budget: { seconds: 20 } });
 * ```
 */
export type RunReport = {
  /** Executions whose handler was entered. */
  started: number;
  /** Executions that succeeded. */
  succeeded: number;
  /** Failed attempts, including ones that will be retried. */
  failed: number;
  /** Executions that returned `context.yield()`. */
  yielded: number;
  /** Executions that returned `context.defer()`. */
  deferred: number;
  /** Executions that ended without an outcome of their own and were queued again. */
  interrupted: number;
  /** Executions that ended with the job quarantined. */
  quarantined: number;
  /** Executions whose result could not be applied, because the lease was lost or the write could not be confirmed. */
  stale: number;
  /** Storage failures that stopped a step from completing. */
  infrastructure: number;
  /** Queued, blocked, running and quarantined jobs left, or `null` when the opportunity ended before they could be counted. */
  remaining: number | null;
};
