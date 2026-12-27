import type { SchedulerIntentChange } from "src/types/internal/SchedulerIntentChange";
import type { SchedulerIntent } from "src/types/SchedulerIntent";

/** Whether the adapter that was enabled has other registration options by now. */
export const isOutdatedIntent = (
  intent: SchedulerIntent,
  current: Omit<SchedulerIntentChange, "enabled">,
) =>
  intent.enabled &&
  intent.adapter === current.adapter &&
  intent.signature !== current.signature;
