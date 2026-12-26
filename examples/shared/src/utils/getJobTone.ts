import type { JobState } from "@priemskiyyy/shift";
import type { Tone } from "./Tone";

const JOB_TONES: Record<JobState, Tone> = {
  queued: "info",
  blocked: "warning",
  running: "info",
  succeeded: "positive",
  failed: "danger",
  cancelled: "neutral",
  expired: "neutral",
  quarantined: "danger",
};

export const getJobTone = (state: JobState): Tone => JOB_TONES[state];
