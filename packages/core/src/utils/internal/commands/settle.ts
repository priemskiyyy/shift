import type { ExecutionCommand } from "src/types/ExecutionCommand";
import type { MutationResult } from "src/types/MutationResult";
import type { QueueTransaction } from "src/types/QueueTransaction";
import type { Settlement } from "src/types/Settlement";
import type { StoredJob } from "src/types/StoredJob";
import { assertUnreachable } from "src/utils/common/assertUnreachable";
import { MINIMUM_REQUEUE_DELAY } from "src/utils/constants/defaults";
import { advanceCounter } from "src/utils/internal/protocol/advanceCounter";
import { checkLease } from "src/utils/internal/protocol/checkLease";
import { delayFrom } from "src/utils/internal/protocol/delayFrom";
import { interruptJob } from "src/utils/internal/protocol/interruptJob";
import { persistJob } from "src/utils/internal/protocol/persistJob";

const getSettlement = (
  job: StoredJob,
  outcome: Settlement,
  at: number,
): StoredJob => {
  if (outcome.status === "succeeded") {
    return {
      ...job,
      lifecycle: { state: "succeeded", output: outcome.output },
      effect: { ...job.effect, outcome: "reported-complete" },
      progress: null,
    };
  }

  if (outcome.status === "quarantined") {
    return {
      ...job,
      lifecycle: { state: "quarantined", error: outcome.error },
    };
  }

  if (outcome.status === "interrupted") {
    return interruptJob(job, { stalled: outcome.stalled, at });
  }

  if (outcome.status === "deferred") {
    return {
      ...job,
      lifecycle: { state: "blocked", reason: outcome.reason },
      timestamps: {
        ...job.timestamps,
        eligible: Math.max(
          advanceCounter(at, MINIMUM_REQUEUE_DELAY),
          outcome.until,
        ),
      },
      counts: { ...job.counts, noProgress: 0 },
    };
  }

  if (outcome.status === "yielded") {
    return {
      ...job,
      lifecycle: { state: "queued", reason: "continuation" },
      timestamps: {
        ...job.timestamps,
        eligible: delayFrom(at, Math.max(MINIMUM_REQUEUE_DELAY, outcome.delay)),
      },
      counts: {
        ...job.counts,
        yield: advanceCounter(job.counts.yield),
        noProgress: 0,
      },
    };
  }

  if (outcome.status === "failed") {
    const failure = advanceCounter(job.counts.failure);

    const next: StoredJob = {
      ...job,
      lifecycle: { state: "failed", error: outcome.error },
      counts: { ...job.counts, failure, noProgress: 0 },
    };

    if (outcome.retry === null || failure > job.policy.retry.maxRetries) {
      return next;
    }

    const eligible = delayFrom(
      at,
      Math.max(MINIMUM_REQUEUE_DELAY, outcome.retry),
    );

    if (job.timestamps.expires !== null && eligible >= job.timestamps.expires) {
      return { ...next, lifecycle: { state: "expired" } };
    }

    return {
      ...next,
      lifecycle: { state: "queued", reason: "retry" },
      timestamps: { ...job.timestamps, eligible },
    };
  }

  return assertUnreachable(outcome);
};

export const settle = async (
  transaction: QueueTransaction,
  command: ExecutionCommand & { outcome: Settlement },
): Promise<MutationResult> => {
  const stored = await transaction.jobs.read(command.lease.job.id);

  if (stored === null) {
    return { status: "stale", reason: "missing" };
  }

  // A phone can sleep for longer than a lease. While the fence matches nobody took the job, so the run may still give it back.
  const isGivenBack = command.outcome.status === "interrupted";

  const checked = checkLease(
    stored,
    command.lease,
    isGivenBack ? null : command.at,
  );

  if (checked.status === "stale") {
    return checked;
  }

  const { job } = checked;

  if (job.lifecycle.cancellation !== null) {
    const next = await persistJob(
      transaction,
      {
        ...job,
        lifecycle: {
          state: "cancelled",
          reason: job.lifecycle.cancellation.reason,
        },
      },
      command.at,
    );

    return { status: "applied", job: next };
  }

  if (job.owner !== null) {
    const owner = await transaction.owners.read(job.owner);

    if (owner === null || owner.state === "revoked") {
      const next = await persistJob(
        transaction,
        { ...job, lifecycle: { state: "cancelled", reason: "owner-revoked" } },
        command.at,
      );

      return { status: "applied", job: next };
    }

    if (
      owner.state !== "active" ||
      owner.revision !== job.lifecycle.lease.owner?.revision
    ) {
      const next = await persistJob(
        transaction,
        interruptJob(job, { stalled: false, at: command.at }),
        command.at,
      );

      return { status: "applied", job: next };
    }
  }

  const next = await persistJob(
    transaction,
    getSettlement(job, command.outcome, command.at),
    command.at,
  );

  return { status: "applied", job: next };
};
