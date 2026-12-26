import type { Settlement } from "src/types/Settlement";
import type { ShiftRuntime } from "src/types/ShiftRuntime";
import type { StoredJob } from "src/types/StoredJob";
import { BACKOFF_DOUBLINGS } from "src/utils/constants/limits";
import { durationSchema } from "src/utils/internal/schema/durationSchema";
import { PermanentJobError } from "src/utils/PermanentJobError";
import { RetryableJobError } from "src/utils/RetryableJobError";
import { ShiftError } from "src/utils/ShiftError";

/** A failure is retried while the job has retries left, unless the handler threw `PermanentJobError`. */
export const classifyFailure = (options: {
  job: StoredJob;
  error: Error;
  runtime: ShiftRuntime;
  signal: AbortSignal;
}): Settlement => {
  const { job, error, runtime } = options;

  const outcome: Extract<Settlement, { status: "failed" }> = {
    status: "failed",
    error: {
      code:
        error instanceof ShiftError && error.code === "TIMEOUT"
          ? "TASK_TIMEOUT"
          : "TASK_FAILED",
      category: "application",
      occurred: runtime.now(),
    },
    retry: null,
  };

  // Settlement refuses a retry once the budget is spent, so only a veto and an abort are decided here.
  if (error instanceof PermanentJobError || options.signal.aborted) {
    return outcome;
  }

  const exponent = Math.min(job.counts.failure, BACKOFF_DOUBLINGS);

  const base = Math.min(
    job.policy.retry.backoff.max,
    job.policy.retry.backoff.initial * 2 ** exponent,
  );

  const jitter =
    job.policy.retry.backoff.jitter === "full"
      ? Math.floor(runtime.random() * (base + 1))
      : base;

  // A retry hint that is not a valid duration is ignored: the backoff still applies.
  const hint =
    error instanceof RetryableJobError && error.retryAfter !== undefined
      ? durationSchema.safeParse(error.retryAfter)
      : null;

  const retryAfter = hint?.success ? hint.data : 0;

  outcome.retry = Math.max(jitter, retryAfter);

  return outcome;
};
