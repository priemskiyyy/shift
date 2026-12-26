import { ShiftError } from "@priemskiyyy/shift";
import { withinBudget } from "@priemskiyyy/shift/adapter";

import type { ExpoBackgroundTaskOptions } from "src/types/ExpoBackgroundTaskOptions";
import type { ExpoTaskEventLike } from "src/types/ExpoTaskEventLike";
import type { OwnedHost } from "src/types/internal/OwnedHost";
import { EXPO_BACKGROUND_TASK } from "src/utils/constants/expoBackgroundTask";

type CreateTaskCallbackOptions = Pick<
  ExpoBackgroundTaskOptions,
  "sdk" | "platform"
> & { owned: OwnedHost };

/** The task manager callback: it hands one OS wake to whichever host currently owns the task. */
export const createTaskCallback =
  (options: CreateTaskCallbackOptions) => async (event: ExpoTaskEventLike) => {
    const { owned, sdk, platform } = options;
    const { success, failed } = EXPO_BACKGROUND_TASK.result;
    const current = owned.host;

    if (current === null) {
      return success;
    }

    if (event.error !== null) {
      current.diagnostic("NATIVE_EVENT_FAILED");

      return failed;
    }

    const controller = current.runtime.createAbortController();
    let subscription: { remove: () => void } | null = null;

    // The pinned SDK never emits this event on iOS (its notification carries no payload), so expiration stays soft-only.
    if (platform === "ios" && sdk.addExpirationListener !== undefined) {
      try {
        subscription = sdk.addExpirationListener(() => controller.abort());
      } catch {
        current.diagnostic("NATIVE_EXPIRATION_UNAVAILABLE");
      }
    }

    try {
      const report = await withinBudget(
        current.runtime,
        current.handle({
          id: event.executionInfo.eventId,
          source: "native",
          signal: controller.signal,
          budget: EXPO_BACKGROUND_TASK.budget,
        }),
        EXPO_BACKGROUND_TASK.budget,
        controller.signal,
      );

      if (report.infrastructure > 0) {
        return failed;
      }

      return success;
    } catch (error) {
      if (
        error instanceof ShiftError &&
        (error.code === "INTERRUPTED" || error.code === "TIMEOUT")
      ) {
        return success;
      }

      current.diagnostic("NATIVE_SERVICE_FAILED");

      return failed;
    } finally {
      controller.abort();
      subscription?.remove();
    }
  };
