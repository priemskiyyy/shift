import type {} from "expo";
import type * as BackgroundTask from "expo-background-task";
import type * as TaskManager from "expo-task-manager";
import type { Platform } from "react-native";
import { expectTypeOf } from "vitest";

import type { ExpoBackgroundTaskLike } from "src/types/ExpoBackgroundTaskLike";
import type { ExpoBackgroundTaskOptions } from "src/types/ExpoBackgroundTaskOptions";
import type { ExpoTaskManagerLike } from "src/types/ExpoTaskManagerLike";
import type { ExpoGlobalLike } from "src/types/internal/ExpoGlobalLike";

expectTypeOf<typeof BackgroundTask>().toExtend<ExpoBackgroundTaskLike>();
expectTypeOf<typeof TaskManager>().toExtend<ExpoTaskManagerLike>();
expectTypeOf<typeof globalThis.expo>().toExtend<ExpoGlobalLike>();
expectTypeOf<typeof TaskManager>().not.toExtend<ExpoBackgroundTaskLike>();
expectTypeOf<typeof Platform.OS>().toExtend<
  ExpoBackgroundTaskOptions["platform"]
>();
