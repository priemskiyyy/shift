import type { ExpoTaskEventLike } from "src/types/ExpoTaskEventLike";

/**
 * The part of `expo-task-manager` the adapter calls. Pass the module itself.
 *
 * @example
 * ```ts
 * import * as TaskManager from "expo-task-manager";
 *
 * const taskManager: ExpoTaskManagerLike = TaskManager;
 * ```
 */
export type ExpoTaskManagerLike = {
  defineTask: (
    name: string,
    callback: (event: ExpoTaskEventLike) => Promise<number>,
  ) => void;
  isTaskDefined: (name: string) => boolean;
  isTaskRegisteredAsync: (name: string) => Promise<boolean>;
  getTaskOptionsAsync: <Options>(name: string) => Promise<Options>;
  isAvailableAsync: () => Promise<boolean>;
};
