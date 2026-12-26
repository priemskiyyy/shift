import type {
  BackgroundReport,
  DiagnosticEvent,
  Observed,
} from "@priemskiyyy/shift";

import type { DevtoolsJob } from "src/types/DevtoolsJob";

/** A frozen, bounded view of the newest jobs, native scheduling and diagnostics. */
export type DevtoolsSnapshot = {
  queue: Observed<{ items: DevtoolsJob[]; next: number | null }>;
  background: BackgroundReport;
  diagnostics: DiagnosticEvent[];
};
