import type { SchedulerHost, SchedulerObservation } from "@priemskiyyy/shift";
import type { SchedulerIntent } from "@priemskiyyy/shift/adapter";

import type { TaskBinding } from "src/types/internal/TaskBinding";
import { EXPO_BACKGROUND_TASK } from "src/utils/constants/expoBackgroundTask";
import { getTaskObservation } from "src/utils/getTaskObservation";

type ReconcileTaskOptions = {
  binding: TaskBinding;
  host: SchedulerHost;
  signature: string;
  intent: SchedulerIntent;
};

/** Makes the OS registration match the desired intent, and reports what it looks like afterwards. */
export const reconcileTask = async (
  options: ReconcileTaskOptions,
): Promise<SchedulerObservation> => {
  const { binding, host, signature, intent } = options;
  const { sdk, id, minutes } = binding;
  const interval = minutes * EXPO_BACKGROUND_TASK.minute;
  const observed = await getTaskObservation(binding, host);

  if (observed.registered === "unknown") {
    return observed;
  }

  if (!intent.enabled) {
    if (observed.registered) {
      await sdk.unregisterTaskAsync(id);
    }

    return getTaskObservation(binding, host);
  }

  if (
    intent.signature !== signature ||
    intent.adapter !== EXPO_BACKGROUND_TASK.kind ||
    observed.availability !== "available"
  ) {
    return {
      ...observed,
      issues: [...observed.issues, "REGISTRATION_NOT_APPLIED"],
    };
  }

  if (observed.registered && observed.interval !== interval) {
    await sdk.unregisterTaskAsync(id);
  }

  if (!observed.registered || observed.interval !== interval) {
    await sdk.registerTaskAsync(id, { minimumInterval: minutes });
  }

  return getTaskObservation(binding, host);
};
