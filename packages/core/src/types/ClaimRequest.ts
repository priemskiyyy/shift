/**
 * Asks to claim one job: the revision the caller saw, who is running it, and
 * the lease it needs.
 */
export type ClaimRequest = {
  job: { id: string; revision: number };
  task: { id: string; version: number };
  runner: { id: string };
  execution: { id: string };
  at: number;
  duration: number;
  scheduler?: { adapter: string; revision: number };
  installation?: { identity: string };
  order?: "priority" | "oldest";
};
