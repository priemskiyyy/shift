import type { SchedulerIntentChange } from "src/types/internal/SchedulerIntentChange";
import type { QueueTransaction } from "src/types/QueueTransaction";
import { advanceCounter } from "src/utils/internal/protocol/advanceCounter";
import { requireNamespace } from "src/utils/internal/protocol/requireNamespace";

export const changeSchedulerIntent = async (
  transaction: QueueTransaction,
  request: SchedulerIntentChange,
) => {
  const previous = await transaction.scheduler.read();
  const namespace = await requireNamespace(transaction);
  const next = { ...request, revision: advanceCounter(previous.revision) };

  await transaction.scheduler.write(next);
  await transaction.namespace.write({
    ...namespace,
    revision: advanceCounter(namespace.revision),
  });

  return next;
};
