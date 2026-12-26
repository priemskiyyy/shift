import type { ShiftRuntime } from "@priemskiyyy/shift";
import type {
  AppState,
  AppStateStatus as ReactNativeAppStateStatus,
} from "react-native";
import { expectTypeOf } from "vitest";

import { reactNativeRuntime } from "src/reactNativeRuntime";
import type { AppStateLike } from "src/types/AppStateLike";
import type { AppStateStatus } from "src/types/internal/AppStateStatus";

declare const strictAppState: typeof AppState;

// Compiled under react-native-strict-api: the generated types 0.86 offers on opt-in and 0.87 makes the default.
expectTypeOf(strictAppState).toExtend<AppStateLike>();
expectTypeOf<AppStateStatus>().toEqualTypeOf<ReactNativeAppStateStatus>();
expectTypeOf(strictAppState.isAvailable).toEqualTypeOf<boolean>();
expectTypeOf(strictAppState.currentState).toEqualTypeOf<
  string | null | undefined
>();
expectTypeOf(
  reactNativeRuntime({ appState: strictAppState, randomUUID: () => "id" }),
).toEqualTypeOf<ShiftRuntime>();
