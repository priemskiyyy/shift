import type { Duration } from "src/types/Duration";

/**
 * How many times a failed run is retried, and how long to wait between
 * attempts.
 *
 * @example
 * ```ts
 * const retry: RetryPolicy = {
 *   maxRetries: 4,
 *   backoff: {
 *     initial: { seconds: 2 },
 *     max: { seconds: 20 },
 *     jitter: "none",
 *   },
 * };
 * ```
 */
export type RetryPolicy = {
  /** Retries after the first failure. With 0, the first error fails the job. `PermanentJobError` never retries. */
  maxRetries: number;
  /** The delay before a retry: `initial`, doubling with each failure up to `max`. `full` jitter picks a random point up to that delay. Defaults to 5 seconds, 5 minutes and `full`. */
  backoff?: {
    initial: Duration;
    max: Duration;
    jitter: "none" | "full";
  };
};
