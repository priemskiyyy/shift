import type { CandidateCursor } from "src/types/CandidateCursor";
import type { CandidateScan } from "src/types/CandidateScan";

/** Negative when `first` is scanned before `second`: by age alone, or by priority, then eligibility, then age. */
export const compareCandidates = (
  first: CandidateCursor,
  second: CandidateCursor,
  order: CandidateScan["order"],
) => {
  if (order === "oldest") {
    return first.sequence - second.sequence;
  }

  if (first.priority !== second.priority) {
    return second.priority - first.priority;
  }

  if (first.eligible !== second.eligible) {
    return first.eligible - second.eligible;
  }

  return first.sequence - second.sequence;
};
