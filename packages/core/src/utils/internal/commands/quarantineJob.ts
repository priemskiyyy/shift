import type { QuarantineRequest } from "src/types/internal/QuarantineRequest";
import type { MutationResult } from "src/types/MutationResult";
import type { QueueTransaction } from "src/types/QueueTransaction";
import { isTerminal } from "src/utils/internal/protocol/isTerminal";
import { persistJob } from "src/utils/internal/protocol/persistJob";

export const quarantineJob = async (
  transaction: QueueTransaction,
  request: QuarantineRequest,
): Promise<MutationResult> => {
  const job = await transaction.jobs.read(request.job.id);

  if (job === null || job.revision !== request.job.revision) {
    return { status: "stale", reason: "revision" };
  }

  if (job.lifecycle.state === "running" || isTerminal(job.lifecycle.state)) {
    return { status: "blocked", reason: "state" };
  }

  return {
    status: "applied",
    job: await persistJob(
      transaction,
      {
        ...job,
        lifecycle: {
          state: "quarantined",
          error: {
            code: request.code,
            category: "contract",
            occurred: request.at,
          },
        },
      },
      request.at,
    ),
  };
};
