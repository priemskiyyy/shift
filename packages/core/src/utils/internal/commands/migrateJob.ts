import type { MigrationRequest } from "src/types/MigrationRequest";
import type { MutationResult } from "src/types/MutationResult";
import type { QueueTransaction } from "src/types/QueueTransaction";
import type { StoredJob } from "src/types/StoredJob";
import { fingerprint } from "src/utils/internal/json/fingerprint";
import { isTerminal } from "src/utils/internal/protocol/isTerminal";
import { persistJob } from "src/utils/internal/protocol/persistJob";

export const migrateJob = async (
  transaction: QueueTransaction,
  request: MigrationRequest,
): Promise<MutationResult> => {
  const job = await transaction.jobs.read(request.job.id);

  if (
    job === null ||
    job.revision !== request.job.revision ||
    job.task.version !== request.job.version
  ) {
    return { status: "stale", reason: "revision" };
  }

  if (job.lifecycle.state === "running" || isTerminal(job.lifecycle.state)) {
    return { status: "blocked", reason: "state" };
  }

  if (job.owner !== null) {
    const owner = await transaction.owners.read(job.owner);

    if (
      owner?.state !== "active" ||
      owner.revision !== request.authority?.revision
    ) {
      return { status: "stale", reason: "owner-changed" };
    }
  }

  const dedupe =
    job.dedupe === null
      ? null
      : {
          ...job.dedupe,
          fingerprint: fingerprint({ input: request.input }),
        };

  const next: StoredJob = {
    ...job,
    dedupe,
    task: { ...job.task, version: request.version },
    policy: { ...request.policy, priority: job.policy.priority },
    payload: {
      status: "retained",
      input: request.input,
      checkpoint: request.checkpoint,
    },
    lifecycle: { state: "queued", reason: "continuation" },
  };

  // The slot compares inputs, so it follows the job to the migrated input.
  if (dedupe !== null) {
    const slot = await transaction.slots.read(dedupe.scope, dedupe.key);

    if (slot?.job.id === job.id) {
      await transaction.slots.write({
        ...slot,
        fingerprint: dedupe.fingerprint,
      });
    }
  }

  return {
    status: "applied",
    job: await persistJob(transaction, next, request.at),
  };
};
