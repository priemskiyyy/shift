import type { RunningJob } from "src/types/internal/RunningJob";
import type { LeaseToken } from "src/types/LeaseToken";
import type { StoredJob } from "src/types/StoredJob";

type LeaseCheck =
  | { status: "current"; job: RunningJob }
  | {
      status: "stale";
      reason: "identity" | "settled" | "replaced" | "expired" | "payload";
    };

/** Whether an execution still has its job. An `at` of `null` does not ask whether its lease has ended. */
export const checkLease = (
  job: StoredJob,
  token: LeaseToken,
  at: number | null,
): LeaseCheck => {
  if (job.namespace !== token.namespace || job.id !== token.job.id) {
    return { status: "stale", reason: "identity" };
  }

  if (job.lifecycle.state !== "running") {
    return { status: "stale", reason: "settled" };
  }

  if (job.payload.status !== "retained") {
    return { status: "stale", reason: "payload" };
  }

  const current = job.lifecycle.lease;

  if (
    current.fence !== token.fence ||
    current.execution.id !== token.execution.id ||
    current.runner.id !== token.runner.id
  ) {
    return { status: "stale", reason: "replaced" };
  }

  if (at !== null && current.expires <= at) {
    return { status: "stale", reason: "expired" };
  }

  return {
    status: "current",
    job: { ...job, lifecycle: job.lifecycle, payload: job.payload },
  };
};
