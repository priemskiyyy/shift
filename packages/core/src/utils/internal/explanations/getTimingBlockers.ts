import type { JobBlocker } from "src/types/JobBlocker";
import type { StoredJob } from "src/types/StoredJob";

type GetTimingBlockersOptions = {
  job: StoredJob;
  at: number;
  leased: boolean;
};

export const getTimingBlockers = (
  options: GetTimingBlockersOptions,
): JobBlocker[] => {
  const { job, at, leased } = options;
  const blockers: JobBlocker[] = [];

  if (job.timestamps.eligible > at) {
    blockers.push({ kind: "timing", reason: "delayed" });
  }

  if (
    job.timestamps.expires !== null &&
    job.timestamps.expires <= at &&
    !leased
  ) {
    blockers.push({ kind: "timing", reason: "expired" });
  }

  return blockers;
};
