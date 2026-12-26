import type { JobPolicy } from "src/types/JobPolicy";
import type { RawEnvelope } from "src/types/RawEnvelope";

/**
 * Replaces a job's task version, input, checkpoint and policy in one atomic
 * step.
 */
export type MigrationRequest = {
  job: { id: string; revision: number; version: number };
  at: number;
  version: number;
  input: RawEnvelope;
  checkpoint: RawEnvelope;
  /** The new version's policy; the job keeps the priority it was enqueued with. */
  policy: JobPolicy;
  authority: { revision: number } | null;
};
