import type { StoredJob } from "src/types/StoredJob";

/** What a view without its payload still reports: the state, and the error of a job that ended badly. */
export const summarizeLifecycle = (lifecycle: StoredJob["lifecycle"]) => {
  if (lifecycle.state === "failed" || lifecycle.state === "quarantined") {
    return { state: lifecycle.state, error: lifecycle.error };
  }

  return { state: lifecycle.state };
};
