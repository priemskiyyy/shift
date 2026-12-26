import type { SchedulerIntent } from "src/types/SchedulerIntent";
import type { SchedulerObservation } from "src/types/SchedulerObservation";

/**
 * What native scheduling looks like right now: the durable intent and the last
 * observation, or why neither exists.
 *
 * @example
 * ```ts
 * const report = jobs.background.status.get();
 *
 * if (report.status === "ready") {
 *   console.log(report.desired.enabled, report.observed.registered);
 * }
 * ```
 */
export type BackgroundReport =
  | { status: "unconfigured" }
  | { status: "uninitialized" }
  | {
      status: "ready";
      desired: SchedulerIntent;
      observed: SchedulerObservation;
    }
  | { status: "disposed" };
