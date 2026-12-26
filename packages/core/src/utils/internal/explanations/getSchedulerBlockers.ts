import type { JobBlocker } from "src/types/JobBlocker";
import type { SchedulerIntent } from "src/types/SchedulerIntent";
import type { SchedulerObservation } from "src/types/SchedulerObservation";

export const getSchedulerBlockers = (
  desired: SchedulerIntent,
  observed: SchedulerObservation | null,
): JobBlocker[] => {
  if (!desired.enabled) {
    return [{ kind: "scheduler", reason: "disabled" }];
  }

  if (observed === null || observed.registered === "unknown") {
    return [{ kind: "scheduler", reason: "unobserved" }];
  }

  if (
    observed.availability === "unavailable" ||
    observed.availability === "restricted"
  ) {
    return [{ kind: "scheduler", reason: "unavailable" }];
  }

  if (!observed.registered) {
    return [{ kind: "scheduler", reason: "registration-missing" }];
  }

  return [];
};
