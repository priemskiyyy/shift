import type { Duration } from "src/types/Duration";

/**
 * A failure that asks for a later retry, such as a server's Retry-After. Any
 * error retries while retries are left; this one sets the earliest time.
 *
 * @example
 * ```ts
 * throw new RetryableJobError("Busy", { seconds: 30 });
 * ```
 */
export class RetryableJobError extends Error {
  retryAfter: Duration | undefined;

  constructor(message: string, retryAfter?: Duration) {
    super(message);
    this.name = "RetryableJobError";
    this.retryAfter = retryAfter;
  }
}
