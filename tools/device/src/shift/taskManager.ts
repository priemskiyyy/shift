import { AppState } from "react-native";
import * as TaskManager from "expo-task-manager";
import type { ExpoTaskManagerLike } from "@priemskiyyy/shift-expo-background-task";
import { record } from "src/journal/record";

/** The real module, with a journal entry before and after every callback the OS delivers. */
export const taskManager: ExpoTaskManagerLike = {
  isTaskDefined: TaskManager.isTaskDefined,
  isTaskRegisteredAsync: TaskManager.isTaskRegisteredAsync,
  getTaskOptionsAsync: TaskManager.getTaskOptionsAsync,
  isAvailableAsync: TaskManager.isAvailableAsync,
  defineTask: (name, callback) => {
    TaskManager.defineTask(name, async (event) => {
      record("callback-started", {
        appState: AppState.currentState,
        event: event.executionInfo.eventId,
      });

      const result = await callback(event);

      record("callback-finished", {
        result,
        appState: AppState.currentState,
        event: event.executionInfo.eventId,
      });

      return result;
    });
  },
};
