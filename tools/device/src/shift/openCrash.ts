import * as SQLite from "expo-sqlite";
import { Shift } from "@priemskiyyy/shift";
import { expoSqlite } from "@priemskiyyy/shift-expo-sqlite";
import { runtime } from "src/shift/runtime";
import { tasks } from "src/shift/tasks";

/** The queue whose process is killed. */
export const openCrash = () =>
  new Shift({
    namespace: "crash-v1",
    runtime,
    queue: expoSqlite({ sdk: SQLite, database: { name: "crash.db" } }),
    tasks,
  });
