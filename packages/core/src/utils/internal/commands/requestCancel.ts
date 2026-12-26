import type { CancelRequest } from "src/types/internal/CancelRequest";
import type { QueueTransaction } from "src/types/QueueTransaction";
import { assertTask } from "src/utils/internal/protocol/assertTask";
import { isTerminal } from "src/utils/internal/protocol/isTerminal";
import { persistJob } from "src/utils/internal/protocol/persistJob";

export const requestCancel = async (
  transaction: QueueTransaction,
  request: CancelRequest,
): Promise<{
  status:
    | "requested"
    | "cancelled-before-start"
    | "cancelled-after-invocation"
    | "already-settled"
    | "missing";
}> => {
  const job = await transaction.jobs.read(request.job.id);

  if (job === null) {
    return { status: "missing" };
  }

  assertTask(job, request.task?.id);

  if (isTerminal(job.lifecycle.state)) {
    return { status: "already-settled" };
  }

  if (job.lifecycle.state === "running") {
    if (job.lifecycle.cancellation === null) {
      await persistJob(
        transaction,
        {
          ...job,
          lifecycle: {
            ...job.lifecycle,
            cancellation: { reason: request.reason, at: request.at },
          },
        },
        request.at,
      );
    }

    return { status: "requested" };
  }

  await persistJob(
    transaction,
    { ...job, lifecycle: { state: "cancelled", reason: request.reason } },
    request.at,
  );

  if (job.counts.execution > 0) {
    return { status: "cancelled-after-invocation" };
  }

  return { status: "cancelled-before-start" };
};
