import type { ShiftRuntime } from "@priemskiyyy/shift";
import type * as Crypto from "expo-crypto";
import type {
  AppState,
  AppStateStatus as ReactNativeAppStateStatus,
} from "react-native";
import { expectTypeOf } from "vitest";

import { reactNativeRuntime } from "src/reactNativeRuntime";
import type { AppStateLike } from "src/types/AppStateLike";
import type { AppStateStatus } from "src/types/internal/AppStateStatus";

declare const appState: typeof AppState;
declare const expoCrypto: typeof Crypto;

expectTypeOf(appState).toExtend<AppStateLike>();
// A status React Native adds must get a mapping in APP_STATES before this compiles.
expectTypeOf<AppStateStatus>().toEqualTypeOf<ReactNativeAppStateStatus>();
// React Native 0.87 and the `react-native-strict-api` types declare `currentState` as a plain string.
expectTypeOf<{
  currentState: null | undefined | string;
  isAvailable: boolean;
  addEventListener: typeof AppState.addEventListener;
}>().toExtend<AppStateLike>();
expectTypeOf(expoCrypto.randomUUID).toExtend<() => string>();
expectTypeOf(
  reactNativeRuntime({ appState, randomUUID: expoCrypto.randomUUID }),
).toEqualTypeOf<ShiftRuntime>();

// @ts-expect-error The AppState module is required; Shift never imports it.
export const withoutAppState = reactNativeRuntime({ randomUUID: () => "id" });

export const notAppState = reactNativeRuntime({
  // @ts-expect-error An object without addEventListener is not an AppState.
  appState: { currentState: "active", isAvailable: true },
  randomUUID: () => "id",
});

// @ts-expect-error The UUID source belongs to the application.
export const withoutRandomUuid = reactNativeRuntime({ appState });
