import type { DiagnosticCode } from "@priemskiyyy/shift";

const DIAGNOSTIC_DESCRIPTIONS: Record<DiagnosticCode, string> = {
  INVALID_CHECKPOINT: "A checkpoint could not be saved.",
  COMPLETION_UNCONFIRMED: "A result could not be confirmed as saved.",
  CONDITION_UNAVAILABLE: "Network state could not be read.",
  PROGRESS_UNCONFIRMED: "A progress update was not saved.",
  UNREADABLE_QUEUE_ROW: "A damaged queue record was skipped.",
  PHYSICAL_EXECUTION_UNRESOLVED:
    "A handler is still running after its turn ended.",
  NATIVE_RECONCILIATION_FAILED: "Background registration could not be applied.",
  FOREGROUND_FAILED: "A foreground run failed.",
  EXECUTION_UNCONFIRMED: "A step failed in storage and was abandoned.",
  NATIVE_SERVICE_FAILED: "A background run failed.",
  NATIVE_EVENT_FAILED: "A background event could not be handled.",
  RETENTION_FAILED:
    "Old payloads could not be cleaned up; it retries at the next start.",
  NATIVE_EXPIRATION_UNAVAILABLE:
    "The OS did not report when background time ends.",
};

export const describeDiagnostic = (code: DiagnosticCode) =>
  DIAGNOSTIC_DESCRIPTIONS[code];
