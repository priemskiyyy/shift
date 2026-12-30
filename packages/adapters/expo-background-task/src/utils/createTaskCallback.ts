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

    // Expo hands the expiration over from SDK 58. In 57 it drops the event, and the listener only waits.
    if (platform === "ios" && sdk.addExpirationListener !== undefined) {
      try {
        subscription = sdk.addExpirationListener(() => controller.abort());
      } catch {
        owned.expiration = "soft-only";
        current.diagnostic("NATIVE_EXPIRATION_UNAVAILABLE");
      }
    }

    try {
      const serviced = current.handle({
        id: event.executionInfo.eventId,
        source: "native",
        signal: controller.signal,
        budget: EXPO_BACKGROUND_TASK.budget,
      });

      const report = await withinBudget(
        current.runtime,
        serviced,
        EXPO_BACKGROUND_TASK.budget,
        controller.signal,
      ).catch((error: Error) => {
        if (!controller.signal.aborted) {
          throw error;
        }

        // The host answers once it stored what the expiration cut off, so the callback ends after that.
        return withinBudget(
          current.runtime,
          serviced,
          EXPO_BACKGROUND_TASK.expirationGrace,
        );
      });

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
