import type { SchedulerIntentChange } from "src/types/internal/SchedulerIntentChange";
import type { QueueTransaction } from "src/types/QueueTransaction";
import type { SchedulerIntent } from "src/types/SchedulerIntent";
import { changeSchedulerIntent } from "src/utils/internal/commands/changeSchedulerIntent";
import { isOutdatedIntent } from "src/utils/internal/protocol/isOutdatedIntent";

/** Looks at the stored intent once more inside its transaction, so it never writes over a `disable()`. */
export const adoptRegistrationOptions = async (
  transaction: QueueTransaction,
  request: Omit<SchedulerIntentChange, "enabled">,
): Promise<SchedulerIntent> => {
  const stored = await transaction.scheduler.read();

  if (!isOutdatedIntent(stored, request)) {
    return stored;
  }

  return changeSchedulerIntent(transaction, { ...request, enabled: true });
};
