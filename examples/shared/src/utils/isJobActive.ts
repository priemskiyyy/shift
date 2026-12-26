import type { JobState } from "@priemskiyyy/shift";

/** A job is active until it settles; only active jobs can be cancelled or explained usefully. */
export const isJobActive = (state: JobState) =>
  state === "queued" || state === "blocked" || state === "running";
