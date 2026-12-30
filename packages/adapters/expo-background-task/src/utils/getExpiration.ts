import type { SchedulerObservation } from "@priemskiyyy/shift";

import type { ExpoBackgroundTaskOptions } from "src/types/ExpoBackgroundTaskOptions";
import type { ExpoGlobalLike } from "src/types/internal/ExpoGlobalLike";
import { EXPO_BACKGROUND_TASK } from "src/utils/constants/expoBackgroundTask";

type GetExpirationOptions = Pick<ExpoBackgroundTaskOptions, "sdk" | "platform">;

/** Whether JavaScript hears that the OS ends a wake. Expo 57 has the same listener and never calls it, so only the version of the native core can tell. */
export const getExpiration = (
  options: GetExpirationOptions,
): SchedulerObservation["expiration"] => {
  const { sdk, platform } = options;
  const host: typeof globalThis & { expo?: ExpoGlobalLike } = globalThis;
  const major = host.expo?.expoModulesCoreVersion?.major ?? 0;

  if (
    platform !== "ios" ||
    sdk.addExpirationListener === undefined ||
    major < EXPO_BACKGROUND_TASK.expirationSdk
  ) {
    return "soft-only";
  }

  return "native";
};
