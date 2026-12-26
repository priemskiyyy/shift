import type { JobState } from "src/types/JobState";
import { assertUnreachable } from "src/utils/common/assertUnreachable";

/**
 * Whether a job state is an end state: succeeded, failed, cancelled or expired.
 *
 * @example
 * ```ts
 * isTerminal("succeeded"); // true
 * ```
 */
export const isTerminal = (state: JobState): boolean => {
  if (
    state === "succeeded" ||
    state === "failed" ||
    state === "cancelled" ||
    state === "expired"
  ) {
    return true;
  }

  if (
    state === "queued" ||
    state === "blocked" ||
    state === "running" ||
    state === "quarantined"
  ) {
    return false;
  }

  return assertUnreachable(state);
};
