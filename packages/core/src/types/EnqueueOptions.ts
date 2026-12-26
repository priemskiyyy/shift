import type { SubmissionOptions } from "src/types/SubmissionOptions";
import type { TaskDefinition } from "src/types/TaskDefinition";
import type { OwnerHandle } from "src/utils/internal/owners/OwnerHandle";

/** Submission policy; owner-required tasks need a durable owner handle. */
export type EnqueueOptions<TDefinition extends TaskDefinition> =
  SubmissionOptions &
    (TDefinition["owned"] extends true
      ? { owner: OwnerHandle }
      : { owner?: never });
