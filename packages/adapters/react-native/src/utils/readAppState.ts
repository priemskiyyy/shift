import type { ShiftRuntime } from "@priemskiyyy/shift";

import type { AppStateLike } from "src/types/AppStateLike";
import { APP_STATES } from "src/utils/constants/appStates";
import { isAppStateStatus } from "src/utils/isAppStateStatus";

/** The state Shift acts on: unknown without an AppState module, without a state, or for a status React Native adds later. */
export const readAppState = ({
  isAvailable,
  currentState,
}: AppStateLike): ReturnType<ShiftRuntime["appState"]> => {
  if (!isAvailable || currentState === null || currentState === undefined) {
    return "unknown";
  }

  if (!isAppStateStatus(currentState)) {
    return "unknown";
  }

  return APP_STATES[currentState];
};
