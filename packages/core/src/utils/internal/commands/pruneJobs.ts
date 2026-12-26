import type { PruneRequest } from "src/types/internal/PruneRequest";
import type { QueueTransaction } from "src/types/QueueTransaction";
import type { StoredJob } from "src/types/StoredJob";
import { persistJob } from "src/utils/internal/protocol/persistJob";

export const pruneJobs = async (
  transaction: QueueTransaction,
  request: PruneRequest,
) => {
  const jobs = await transaction.jobs.query({
    states: ["succeeded", "failed", "cancelled", "expired"],
    payload: "retained",
    settled: { before: request.before },
    order: "oldest",
    limit: request.limit,
  });

  let pruned = 0;

  for (const job of jobs) {
    const next: StoredJob = {
      ...job,
      payload: { status: "pruned", at: request.at },
      progress: null,
    };

    if (next.lifecycle.state === "succeeded") {
      next.lifecycle = { state: "succeeded", output: { kind: "absent" } };
    }

    await persistJob(transaction, next, request.at);
    pruned += 1;
  }

  return { pruned };
};
