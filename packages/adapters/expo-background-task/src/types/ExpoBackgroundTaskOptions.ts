import type { Duration } from "@priemskiyyy/shift";

import type { ExpoBackgroundTaskLike } from "src/types/ExpoBackgroundTaskLike";
import type { ExpoTaskManagerLike } from "src/types/ExpoTaskManagerLike";

/** Options for `expoBackgroundTask`. */
export type ExpoBackgroundTaskOptions = {
  /** The `expo-background-task` module. */
  sdk: ExpoBackgroundTaskLike;
  /** The `expo-task-manager` module. */
  taskManager: ExpoTaskManagerLike;
  /** A stable task ID of 1 to 200 characters. */
  registration: { id: string };
  /** Pass `Platform.OS`. Only `"ios"` reports when the OS ends background time. */
  platform: "ios" | "android" | "windows" | "macos" | "web";
  /** The minimum wake interval. At least 15 minutes, which is also the default. */
  interval?: Duration;
};
