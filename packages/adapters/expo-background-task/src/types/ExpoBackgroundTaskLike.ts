/**
 * The part of `expo-background-task` the adapter calls. Pass the module itself.
 *
 * @example
 * ```ts
 * import * as BackgroundTask from "expo-background-task";
 *
 * const sdk: ExpoBackgroundTaskLike = BackgroundTask;
 * ```
 */
export type ExpoBackgroundTaskLike = {
  getStatusAsync: () => Promise<number>;
  registerTaskAsync: (
    name: string,
    options: { minimumInterval: number },
  ) => Promise<void>;
  unregisterTaskAsync: (name: string) => Promise<void>;
  addExpirationListener?: (listener: () => void) => { remove: () => void };
};
