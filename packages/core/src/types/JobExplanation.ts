import type { JobBlocker } from "src/types/JobBlocker";
import type { JobState } from "src/types/JobState";
import type { QueueCapabilities } from "src/types/QueueCapabilities";
import type { SchedulerIntent } from "src/types/SchedulerIntent";
import type { SchedulerObservation } from "src/types/SchedulerObservation";
import type { ShiftRuntime } from "src/types/ShiftRuntime";
import type { StoredJob } from "src/types/StoredJob";

/**
 * A passive observation of admission and scheduling facts, never a delivery
 * promise.
 *
 * @example
 * ```ts
 * const explanation = await jobs.job(id).explain();
 *
 * if (explanation.status === "missing") {
 *   return;
 * }
 *
 * console.log(explanation.job.state, explanation.caveats);
 * ```
 */
export type JobExplanation =
  | { status: "missing" }
  | {
      status: "ready";
      job: { id: string; state: JobState; task: StoredJob["task"] };
      observed: { at: number; revision: number };
      eligibility: { at: number; expires: number | null };
      blockers: JobBlocker[];
      effect: StoredJob["effect"];
      execution: {
        lease: { valid: boolean; expires: number | null };
        physical: { available: boolean };
        foreground: {
          requested: boolean;
          state: ReturnType<ShiftRuntime["appState"]>;
        };
      };
      scheduling: {
        desired: SchedulerIntent;
        observed: SchedulerObservation | null;
      };
      storage: { kind: string; capabilities: QueueCapabilities };
      caveats: string[];
    };
