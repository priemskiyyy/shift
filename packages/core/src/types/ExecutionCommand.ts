import type { LeaseToken } from "src/types/LeaseToken";

/**
 * The common shape of a command from a running execution: its lease, the time,
 * and the scheduler intent it relied on.
 */
export type ExecutionCommand = {
  lease: LeaseToken;
  at: number;
  scheduler?: { adapter: string; revision: number };
};
