import type { AppStateStatus } from "src/types/internal/AppStateStatus";
import { APP_STATES } from "src/utils/constants/appStates";

/** Whether a reported state is one of React Native's statuses; an inherited key such as `toString` is not. */
export const isAppStateStatus = (state: string): state is AppStateStatus =>
  Object.prototype.hasOwnProperty.call(APP_STATES, state);
