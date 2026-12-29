import { Platform } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import * as BackgroundTask from "expo-background-task";
import * as SQLite from "expo-sqlite";
import { Reach } from "@priemskiyyy/reach";
import { netInfo } from "@priemskiyyy/reach-netinfo";
import { Shift } from "@priemskiyyy/shift";
import { expoBackgroundTask } from "@priemskiyyy/shift-expo-background-task";
import { expoSqlite } from "@priemskiyyy/shift-expo-sqlite";
import { runtime } from "src/shift/runtime";
import { taskManager } from "src/shift/taskManager";
import { wakeTasks } from "src/shift/wakeTasks";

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
    network: new Reach({
      adapter: netInfo({
        sdk: NetInfo,
        platform: Platform.OS,
        internet: "ignore",
      }),
    }),
    tasks: wakeTasks,
    limits: { concurrency: 2 },
  });

  jobs.background.define();

  return jobs;
};
