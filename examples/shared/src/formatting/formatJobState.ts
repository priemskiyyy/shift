import type { JobState } from "@priemskiyyy/shift";

const JOB_STATE_LABELS: Record<JobState, string> = {
  queued: "Queued",
  blocked: "Waiting",
  running: "Running",
  succeeded: "Done",
  failed: "Failed",
  cancelled: "Cancelled",
  expired: "Expired",
  quarantined: "Quarantined",
};

export const formatJobState = (state: JobState) => JOB_STATE_LABELS[state];
