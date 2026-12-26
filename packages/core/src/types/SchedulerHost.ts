import type { DiagnosticCode } from "src/types/DiagnosticCode";
import type { ExecutionOpportunity } from "src/types/ExecutionOpportunity";
import type { RunReport } from "src/types/RunReport";
import type { ShiftRuntime } from "src/types/ShiftRuntime";

/**
 * What Shift gives a scheduler adapter: the runtime, a way to hand each native
 * wake over, and a way to report a diagnostic.
 *
 * @example
 * ```ts
 * const definition = adapter.define(host);
 *
 * host.diagnostic("NATIVE_EVENT_FAILED");
 * ```
 */
export type SchedulerHost = {
  registration: { id: string };
  runtime: ShiftRuntime;
  handle: (opportunity: ExecutionOpportunity) => Promise<RunReport>;
  diagnostic: (code: DiagnosticCode) => void;
};
