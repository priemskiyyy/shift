import * as SQLite from "expo-sqlite";
import { Shift } from "@priemskiyyy/shift";
import { expoSqlite } from "@priemskiyyy/shift-expo-sqlite";
import { runtime } from "src/shift/runtime";
import { tasks } from "src/shift/tasks";

export const openRestored = (identity: string | null) =>
  new Shift({
    namespace: "restore-v1",
    runtime,
    queue: expoSqlite({ sdk: SQLite, database: { name: "restore.db" } }),
    installation: { identity },
    tasks,
  });
