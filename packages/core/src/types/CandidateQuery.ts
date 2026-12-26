import type { CandidateCursor } from "src/types/CandidateCursor";

/**
 * Asks for the next runnable jobs at a time, in claim order, after a cursor.
 */
export type CandidateQuery = {
  at: number;
  order: "priority" | "oldest";
  after: CandidateCursor | null;
  limit: number;
};
