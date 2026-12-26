import type { ControlLease } from "src/types/ControlLease";
import type { DedupeSlot } from "src/types/DedupeSlot";
import type { SchedulerIntent } from "src/types/SchedulerIntent";
import type { StoredJob } from "src/types/StoredJob";
import type { StoredNamespace } from "src/types/StoredNamespace";
import type { StoredOwner } from "src/types/StoredOwner";
import type { SubmissionReceipt } from "src/types/SubmissionReceipt";

export type MockQueueState = {
  namespace: StoredNamespace | null;
  jobs: Map<string, StoredJob>;
  owners: Map<string, StoredOwner>;
  receipts: Map<string, SubmissionReceipt>;
  slots: Map<string, DedupeSlot>;
  scheduler: SchedulerIntent;
  control: ControlLease | null;
};
