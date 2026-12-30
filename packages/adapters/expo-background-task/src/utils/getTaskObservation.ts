import type { SchedulerHost, SchedulerObservation } from "@priemskiyyy/shift";

import type { TaskBinding } from "src/types/internal/TaskBinding";
import { EXPO_BACKGROUND_TASK } from "src/utils/constants/expoBackgroundTask";

/** Reads what the OS reports about one task: availability, registration and interval. */
export const getTaskObservation = async (
  binding: TaskBinding,
  host: SchedulerHost,
): Promise<SchedulerObservation> => {
  const { sdk, taskManager, id, owned } = binding;

  if (!(await taskManager.isAvailableAsync())) {
    return {
      availability: "unavailable",
      registered: "unknown",
      interval: null,
      inspected: host.runtime.now(),
      expiration: owned.expiration,
      issues: ["TASK_MANAGER_UNAVAILABLE"],
    };
  }

  const status = await sdk.getStatusAsync();
  const registered = await taskManager.isTaskRegisteredAsync(id);

  const options = registered
    ? await taskManager.getTaskOptionsAsync<{
        minimumInterval?: number;
      } | null>(id)
    : null;

  return {
    availability:
      status === EXPO_BACKGROUND_TASK.status.available
        ? "available"
        : "restricted",
    registered,
    interval:
      options?.minimumInterval === undefined
        ? null
        : options.minimumInterval * EXPO_BACKGROUND_TASK.minute,
    inspected: host.runtime.now(),
    expiration: owned.expiration,
    issues: [],
  };
};
