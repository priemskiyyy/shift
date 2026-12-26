import type { ExpoBackgroundTaskLike } from "src/types/ExpoBackgroundTaskLike";
import type { ExpoTaskEventLike } from "src/types/ExpoTaskEventLike";
import type { ExpoTaskManagerLike } from "src/types/ExpoTaskManagerLike";

/** A fake of `expo-background-task` and `expo-task-manager` that records what the adapter did to them. */

export const createFakeExpoBackgroundTask = () => {
  const callbacks = new Map<
    string,
    (event: ExpoTaskEventLike) => Promise<number>
  >();

  const tasks = new Map<string, number>();
  let registrations = 0;
  let removals = 0;
  let expiry: (() => void) | null = null;
  let availability = true;
  let status = 2;

  const sdk: ExpoBackgroundTaskLike = {
    getStatusAsync: async () => status,
    // The real module keeps an existing registration instead of replacing it.
    registerTaskAsync: async (name, options) => {
      if (tasks.has(name)) {
        return;
      }

      tasks.set(name, options.minimumInterval);
      registrations += 1;
    },
    unregisterTaskAsync: async (name) => {
      tasks.delete(name);
      removals += 1;
    },
    addExpirationListener: (listener) => {
      expiry = listener;

      return {
        remove: () => {
          expiry = null;
        },
      };
    },
  };

  const taskManager: ExpoTaskManagerLike = {
    defineTask: (name, callback) => {
      callbacks.set(name, callback);
    },
    isTaskDefined: (name) => callbacks.has(name),
    isTaskRegisteredAsync: async (name) => tasks.has(name),
    getTaskOptionsAsync: async <Options>(name: string): Promise<Options> =>
      JSON.parse(JSON.stringify({ minimumInterval: tasks.get(name) ?? 15 })),
    isAvailableAsync: async () => availability,
  };

  return {
    sdk,
    taskManager,
    callbacks,
    counts: () => ({ registrations, removals }),
    registered: (name = "native") => tasks.has(name),
    expire: () => expiry?.(),
    listening: () => expiry !== null,
    setAvailability: (value: boolean) => {
      availability = value;
    },
    setStatus: (value: number) => {
      status = value;
    },
    setInterval: (value: number) => {
      for (const name of tasks.keys()) {
        tasks.set(name, value);
      }
    },
  };
};
