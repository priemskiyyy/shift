import type { QueueTransaction } from "src/types/QueueTransaction";
import type { SubmitRequest } from "src/types/SubmitRequest";
import { persistJob } from "src/utils/internal/protocol/persistJob";

/** Settles the job that holds the dedupe slot when its start deadline has passed, so that new work never joins one that cannot run. */
export const releaseExpiredSlot = async (
  transaction: QueueTransaction,
  request: SubmitRequest,
) => {
  if (request.dedupe === null) {
    return;
  }

  const { scope, key } = request.dedupe;
  const slot = await transaction.slots.read(scope, key);

  if (slot === null) {
    return;
  }

  // A damaged record keeps its slot, and the enqueue joins it.
  const job = await transaction.jobs.read(slot.job.id).catch(() => null);

  if (
    job === null ||
    (job.lifecycle.state !== "queued" && job.lifecycle.state !== "blocked") ||
    job.timestamps.expires === null ||
    job.timestamps.expires > request.timing.at
  ) {
    return;
  }

  await persistJob(
    transaction,
    { ...job, lifecycle: { state: "expired" } },
    request.timing.at,
  );
};
