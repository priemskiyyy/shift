import type { CandidateCursor } from "src/types/CandidateCursor";
import type { StoredJob } from "src/types/StoredJob";

/**
 * One page of runnable jobs in claim order, the cursor of the next page, and
 * how many rows were too damaged to read.
 */
export type CandidatePage = {
  jobs: StoredJob[];
  next: CandidateCursor | null;
  unreadable: number;
  order: "priority" | "oldest";
};
