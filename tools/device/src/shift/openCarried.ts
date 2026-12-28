import * as OPSQLite from "@op-engineering/op-sqlite";
import { Shift } from "@priemskiyyy/shift";
import { opSqlite } from "@priemskiyyy/shift-op-sqlite";
import { runtime } from "src/shift/runtime";
import { tasks } from "src/shift/tasks";

/** A queue that the build with op-sqlite alone creates, and the build with both libraries opens again. */
export const openCarried = () =>
  new Shift({
    namespace: "carried-v1",
    runtime,
    queue: opSqlite({ sdk: OPSQLite, database: { name: "carried.db" } }),
    tasks,
  });
