import type { ShiftErrorCode } from "src/types/ShiftErrorCode";

/**
 * What a `ShiftError` is made of.
 *
 * @example
 * ```ts
 * throw new ShiftError({
 *   code: "UNAVAILABLE",
 *   message: "No scheduler is configured.",
 * });
 * ```
 */
export type ShiftErrorOptions = {
  /** The stable code callers branch on. */
  code: ShiftErrorCode;
  /** A bounded message with no private payload. */
  message: string;
  /** The underlying failure, such as a driver error. */
  cause?: Error | undefined;
};
