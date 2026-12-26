import type { JobState } from "@priemskiyyy/shift";

export const OUTCOME_LEGEND: Array<{ state: JobState; meaning: string }> = [
  {
    state: "queued",
    meaning:
      "Saved on the device and waiting for a turn, the network or a retry.",
  },
  {
    state: "blocked",
    meaning: "Put off by the task until a set time.",
  },
  {
    state: "running",
    meaning: "The task is working on it and holds the job's 60 s lease.",
  },
  {
    state: "succeeded",
    meaning: "The handler returned and the result is saved.",
  },
  { state: "failed", meaning: "Retries ran out or the failure was final." },
  { state: "cancelled", meaning: "Cancelled, or its crew session ended." },
  { state: "expired", meaning: "The last allowed start time passed." },
  {
    state: "quarantined",
    meaning: "Held back for review; it will not run again alone.",
  },
];
