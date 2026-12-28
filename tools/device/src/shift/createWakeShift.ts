import { Platform } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import * as BackgroundTask from "expo-background-task";
import * as SQLite from "expo-sqlite";
import { Shift } from "@priemskiyyy/shift";
import { expoBackgroundTask } from "@priemskiyyy/shift-expo-background-task";
import { expoSqlite } from "@priemskiyyy/shift-expo-sqlite";
import { netInfo } from "@priemskiyyy/shift-netinfo";
import { runtime } from "src/shift/runtime";
import { taskManager } from "src/shift/taskManager";
import { wakeTasks } from "src/shift/wakeTasks";

/** The Shift that only a native wake may run: nothing in this app calls its `start()` except the case that reads what a wake left behind. */
export const createWakeShift = () => {
  const jobs = new Shift({
    namespace: "wake-v1",
    runtime,
    queue: expoSqlite({ sdk: SQLite, database: { name: "wake.db" } }),
    scheduler: expoBackgroundTask({
      sdk: BackgroundTask,
      taskManager,
      registration: { id: "dev.priemskiyyy.shift.evidence.jobs" },
      platform: Platform.OS,
    }),
    network: netInfo({
      sdk: NetInfo,
      platform: Platform.OS,
      reachability: "ignore",
    }),
    tasks: wakeTasks,
    limits: { concurrency: 2 },
  });

  jobs.background.define();

  return jobs;
};
