import type { StoredJob } from "src/types/StoredJob";
import {
  MINIMUM_REQUEUE_DELAY,
  STALL_LIMIT,
} from "src/utils/constants/defaults";
import { advanceCounter } from "src/utils/internal/protocol/advanceCounter";

/**
 * Requeues a job whose run ended without settling. A run is stalled when the
 * process died or the handler outlasted its budget; consecutive stalled runs
 * that saved no checkpoint quarantine the job as a crash loop.
 */
export const interruptJob = (
  job: StoredJob,
  options: { stalled: boolean; at: number },
): StoredJob => {
  const { stalled, at } = options;

  const progress = job.checkpoint.revision !== job.checkpoint.claimed;
  const stall = stalled ? 1 : 0;
  const noProgress = progress ? 0 : job.counts.noProgress + stall;

  const next: StoredJob = {
    ...job,
    lifecycle: { state: "queued", reason: "interruption-recovery" },
    timestamps: {
      ...job.timestamps,
      eligible: advanceCounter(at, MINIMUM_REQUEUE_DELAY),
    },
    counts: {
      ...job.counts,
      interruption: advanceCounter(job.counts.interruption),
      noProgress,
    },
  };

  if (noProgress >= STALL_LIMIT) {
    next.lifecycle = {
      state: "quarantined",
      error: { code: "NO_PROGRESS", category: "interruption", occurred: at },
    };
  }

  return next;
};
