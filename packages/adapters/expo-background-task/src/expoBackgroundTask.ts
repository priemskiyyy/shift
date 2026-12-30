import type { SchedulerAdapter } from "@priemskiyyy/shift";
import { ShiftError } from "@priemskiyyy/shift";
import { toMilliseconds } from "@priemskiyyy/shift/adapter";

import type { ExpoBackgroundTaskOptions } from "src/types/ExpoBackgroundTaskOptions";
import type { TaskBinding } from "src/types/internal/TaskBinding";
import { EXPO_BACKGROUND_TASK } from "src/utils/constants/expoBackgroundTask";
import { createTaskCallback } from "src/utils/createTaskCallback";
import { getExpiration } from "src/utils/getExpiration";
import { getOwnedHosts } from "src/utils/getOwnedHosts";
import { getTaskObservation } from "src/utils/getTaskObservation";
import { reconcileTask } from "src/utils/reconcileTask";

/**
 * One namespace-owned Expo task trampoline. Define it at bundle entry, so a
 * background wake can run before React mounts.
 *
 * @example
 * ```ts
 * const scheduler = expoBackgroundTask({
 *   sdk: BackgroundTask,
 *   taskManager: TaskManager,
 *   registration: { id: "app.shift.sync" },
 *   platform: Platform.OS,
 * });
 * ```
 */
export const expoBackgroundTask = (
  options: ExpoBackgroundTaskOptions,
): SchedulerAdapter => {
  const { sdk, taskManager, platform } = options;
  const registration = { ...options.registration };

  const interval =
    options.interval === undefined
      ? EXPO_BACKGROUND_TASK.interval
      : toMilliseconds(options.interval);

  if (
    registration.id.length === 0 ||
    registration.id.length > EXPO_BACKGROUND_TASK.maxIdLength ||
    interval < EXPO_BACKGROUND_TASK.interval
  ) {
    throw new ShiftError({
      code: "INVALID_CONFIGURATION",
      message:
        "Use a stable registration ID and an interval of at least 15 minutes.",
    });
  }

  const minutes = Math.ceil(interval / EXPO_BACKGROUND_TASK.minute);
  const signature = JSON.stringify({ registration: registration.id, minutes });

  return {
    kind: EXPO_BACKGROUND_TASK.kind,
    signature,
    define: (host) => {
      const hosts = getOwnedHosts(taskManager);
      const previous = hosts.get(registration.id);

      if (previous?.host !== null && previous !== undefined) {
        throw new ShiftError({
          code: "INVALID_CONFIGURATION",
          message: "This native registration already has a live Shift host.",
        });
      }

      if (
        previous === undefined &&
        taskManager.isTaskDefined(registration.id)
      ) {
        throw new ShiftError({
          code: "INVALID_CONFIGURATION",
          message: "This native task name belongs to another definition.",
        });
      }

      if (previous !== undefined && previous.signature !== signature) {
        throw new ShiftError({
          code: "INVALID_CONFIGURATION",
          message:
            "An existing trampoline has incompatible options. Reload the runtime after changing scheduler configuration.",
        });
      }

      const owned = previous ?? {
        host,
        signature,
        expiration: getExpiration({ sdk, platform }),
      };

      owned.host = host;

      if (previous === undefined) {
        taskManager.defineTask(
          registration.id,
          createTaskCallback({ owned, sdk, platform }),
        );
      }

      hosts.set(registration.id, owned);

      const binding: TaskBinding = {
        sdk,
        taskManager,
        id: registration.id,
        minutes,
        owned,
      };

      return {
        inspect: () => getTaskObservation(binding, host),
        reconcile: (intent) =>
          reconcileTask({ binding, host, signature, intent }),
        dispose: () => {
          if (owned.host === host) {
            owned.host = null;
          }
        },
      };
    },
  };
};
