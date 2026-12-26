import type { ShiftErrorCode } from "src/types/ShiftErrorCode";
import type { ShiftErrorOptions } from "src/types/ShiftErrorOptions";

/**
 * A bounded library failure without private payloads.
 *
 * @example
 * ```ts
 * if (error instanceof ShiftError && error.code === "CAPACITY") {
 *   showBackpressure();
 * }
 * ```
 */
export class ShiftError extends Error {
  code: ShiftErrorCode;

  constructor(options: ShiftErrorOptions) {
    super(options.message);
    this.name = "ShiftError";
    this.code = options.code;

    if (options.cause !== undefined) {
      this.cause = options.cause;
    }
  }
}
