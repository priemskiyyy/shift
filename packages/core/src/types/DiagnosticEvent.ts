import type { DiagnosticCode } from "src/types/DiagnosticCode";

/**
 * One payload-free signal about a condition Shift absorbed, in the order it
 * happened.
 *
 * @example
 * ```ts
 * const events: DiagnosticEvent[] = jobs.diagnostics.get();
 * ```
 */
export type DiagnosticEvent = {
  sequence: number;
  code: DiagnosticCode;
  at: number;
};
