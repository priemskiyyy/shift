import type { ExpoBackgroundTaskLike } from "src/types/ExpoBackgroundTaskLike";
import type { ExpoTaskManagerLike } from "src/types/ExpoTaskManagerLike";

/** The SDK modules and the registration one native task is read and changed through. */
export type TaskBinding = {
  sdk: ExpoBackgroundTaskLike;
  taskManager: ExpoTaskManagerLike;
  id: string;
  minutes: number;
};
