import { AppState, Platform } from "react-native";
import * as Crypto from "expo-crypto";
import * as SQLite from "expo-sqlite";
import * as BackgroundTask from "expo-background-task";
import * as TaskManager from "expo-task-manager";
import NetInfo from "@react-native-community/netinfo";
import { SQLiteStorage } from "expo-sqlite/kv-store";
import { Reach } from "@priemskiyyy/reach";
import { netInfo } from "@priemskiyyy/reach-netinfo";
import { Shift } from "@priemskiyyy/shift";
import { expoBackgroundTask } from "@priemskiyyy/shift-expo-background-task";
import { expoSqlite } from "@priemskiyyy/shift-expo-sqlite";
import { reactNativeRuntime } from "@priemskiyyy/shift-react-native";
import {
  CrewSession,
  createDispatchTasks,
  createFieldApi,
  createLabNetwork,
  createLabRuntime,
} from "example-shared";
import type { DispatchMode } from "src/shift/DispatchMode";

// One simulated server and one lab clock outlive every Dispatch, so "Kill app mid-job"
// restarts the app but not the world: the server still remembers what it applied.
const api = createFieldApi();

const clock = createLabRuntime(
  reactNativeRuntime({
    appState: AppState,
    randomUUID: Crypto.randomUUID,
  }),
);

const mode: DispatchMode = "device";

// A cold iOS wake has no reachability verdict yet, and the OS only wakes the app
// with a connection, so the link state is the evidence the native path can use.
const network = createLabNetwork(
  new Reach({
    adapter: netInfo({
      sdk: NetInfo,
      platform: Platform.OS,
      internet: "ignore",
    }),
  }),
  api.lab,
);

/**
 * Builds one Dispatch: the Shift and the crew session around the shared backend.
 * Native storage is SQLite, so jobs survive a restart. `createDispatch.web.ts`
 * is the web twin with an in-memory queue and no scheduler.
 */
export const createDispatch = () => {
  const jobs = new Shift({
    namespace: "dispatch-v1",
    runtime: clock.runtime,
    queue: expoSqlite({
      sdk: SQLite,
      database: { name: "dispatch.db" },
    }),
    scheduler: expoBackgroundTask({
      sdk: BackgroundTask,
      taskManager: TaskManager,
      registration: { id: "dev.shift.dispatch.jobs" },
      platform: Platform.OS,
    }),
    network,
    tasks: createDispatchTasks(api),
    limits: { concurrency: 2 },
  });

  jobs.background.define();

  return {
    mode,
    jobs,
    api,
    clock,
    session: new CrewSession({
      owners: jobs.owners,
      storage: new SQLiteStorage("dispatch-session.db"),
      randomUUID: Crypto.randomUUID,
    }),
    start: async () => {
      await jobs.ready();
      await jobs.start();
      await jobs.background.refresh();
    },
    dispose: () => jobs.dispose(),
  };
};
