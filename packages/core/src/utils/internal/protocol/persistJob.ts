import type { QueueTransaction } from "src/types/QueueTransaction";
import type { StoredJob } from "src/types/StoredJob";
import { advanceCounter } from "src/utils/internal/protocol/advanceCounter";
import { isTerminal } from "src/utils/internal/protocol/isTerminal";
import { requireNamespace } from "src/utils/internal/protocol/requireNamespace";

export const persistJob = async <TJob extends StoredJob>(
  transaction: QueueTransaction,
  job: TJob,
  at: number,
): Promise<StoredJob & Pick<TJob, "lifecycle" | "payload">> => {
  const next = {
    ...job,
    revision: advanceCounter(job.revision),
    timestamps: { ...job.timestamps, updated: at },
  };

  const namespace = await requireNamespace(transaction);

  if (isTerminal(next.lifecycle.state)) {
    if (next.timestamps.settled === null) {
      next.timestamps.settled = at;
    }

    if (next.dedupe !== null) {
      const slot = await transaction.slots.read(
        next.dedupe.scope,
        next.dedupe.key,
      );

      if (slot?.job.id === next.id) {
        await transaction.slots.remove(next.dedupe.scope, next.dedupe.key);
      }
    }
  }

  await transaction.jobs.write(next);
  await transaction.namespace.write({
    ...namespace,
    revision: advanceCounter(namespace.revision),
  });

  return next;
};
