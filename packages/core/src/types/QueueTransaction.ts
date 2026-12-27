import type { CandidatePage } from "src/types/CandidatePage";
import type { CandidateQuery } from "src/types/CandidateQuery";
import type { ControlLease } from "src/types/ControlLease";
import type { DedupeSlot } from "src/types/DedupeSlot";
import type { JobQuery } from "src/types/JobQuery";
import type { OwnerDescriptor } from "src/types/OwnerDescriptor";
import type { SchedulerIntent } from "src/types/SchedulerIntent";
import type { StoredJob } from "src/types/StoredJob";
import type { StoredNamespace } from "src/types/StoredNamespace";
import type { StoredOwner } from "src/types/StoredOwner";
import type { SubmissionReceipt } from "src/types/SubmissionReceipt";

/**
 * Storage primitives used only inside the queue protocol's atomic commands.
 *
 * @example
 * ```ts
 * const job = await transaction.jobs.read(id);
 *
 * if (job !== null) {
 *   await transaction.jobs.write({ ...job, revision: job.revision + 1 });
 * }
 * ```
 */
export type QueueTransaction = {
  namespace: {
    read: () => Promise<StoredNamespace | null>;
    /** Creates the record or replaces it. */
    write: (value: StoredNamespace) => Promise<void>;
  };
  jobs: {
    read: (id: string) => Promise<StoredJob | null>;
    write: (job: StoredJob) => Promise<void>;
    query: (query: JobQuery) => Promise<StoredJob[]>;
    /** Runnable jobs in claim order, without the ones of a paused owner. */
    candidates: (query: CandidateQuery) => Promise<CandidatePage>;
    countLeases: (at: number) => Promise<number>;
    countPending: () => Promise<number>;
  };
  owners: {
    read: (owner: OwnerDescriptor) => Promise<StoredOwner | null>;
    current: (key: string) => Promise<StoredOwner | null>;
    write: (owner: StoredOwner) => Promise<void>;
  };
  receipts: {
    read: (scope: string, request: string) => Promise<SubmissionReceipt | null>;
    write: (receipt: SubmissionReceipt) => Promise<void>;
  };
  slots: {
    read: (scope: string, key: string) => Promise<DedupeSlot | null>;
    /** Creates the slot or replaces it: a migration rewrites the fingerprint of a slot that exists. */
    write: (slot: DedupeSlot) => Promise<void>;
    remove: (scope: string, key: string) => Promise<void>;
  };
  scheduler: {
    read: () => Promise<SchedulerIntent>;
    write: (intent: SchedulerIntent) => Promise<void>;
  };
  control: {
    read: () => Promise<ControlLease | null>;
    write: (lease: ControlLease) => Promise<void>;
  };
};
