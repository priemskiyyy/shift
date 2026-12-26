import type { JobState } from "src/types/JobState";
import type { MutationResult } from "src/types/MutationResult";
import type { RunReport } from "src/types/RunReport";
import type { StoredJob } from "src/types/StoredJob";

type Counter = Extract<
  keyof RunReport,
  | "succeeded"
  | "failed"
  | "yielded"
  | "deferred"
  | "interrupted"
  | "quarantined"
>;

type Queued = Extract<StoredJob["lifecycle"], { state: "queued" }>;

// A run that ends without a result (cancelled, expired, interrupted) counts as interrupted; `new` and `running` cannot follow a settlement.
const STATE_COUNTERS = {
  running: "interrupted",
  succeeded: "succeeded",
  failed: "failed",
  cancelled: "interrupted",
  expired: "interrupted",
  quarantined: "quarantined",
  blocked: "deferred",
} satisfies Record<Exclude<JobState, "queued">, Counter>;

const QUEUED_COUNTERS = {
  new: "interrupted",
  retry: "failed",
  continuation: "yielded",
  "interruption-recovery": "interrupted",
} satisfies Record<Queued["reason"], Counter>;

export const countResult = (result: MutationResult, report: RunReport) => {
  if (result.status !== "applied") {
    report.stale += 1;

    if (result.reason === "persistence") {
      report.infrastructure += 1;
    }

    return;
  }

  const state = result.job.lifecycle;

  if (state.state === "queued") {
    report[QUEUED_COUNTERS[state.reason]] += 1;

    return;
  }

  report[STATE_COUNTERS[state.state]] += 1;
};
