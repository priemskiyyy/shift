/**
 * An application failure that is final, whatever retries are left.
 *
 * @example
 * ```ts
 * throw new PermanentJobError("The operation was rejected.");
 * ```
 */
export class PermanentJobError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PermanentJobError";
  }
}
