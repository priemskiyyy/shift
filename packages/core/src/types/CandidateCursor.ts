/**
 * A position in the candidate order, used to continue a scan after the page
 * that was read.
 */
export type CandidateCursor = {
  priority: number;
  eligible: number;
  sequence: number;
};
