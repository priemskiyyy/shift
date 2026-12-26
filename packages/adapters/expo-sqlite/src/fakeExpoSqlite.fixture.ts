import { openNodeSqlite } from "@priemskiyyy/shift-sqlite/testing";

import type { ExpoSqliteLike } from "src/types/ExpoSqliteLike";

/** An expo-sqlite-shaped module over a real node:sqlite database. It reports the SQLite 3.50.3 that expo-sqlite 57.0.3 bundles, which predates the WAL reset fix. */
export const createFakeExpoSqlite = (): ExpoSqliteLike => ({
  openDatabaseAsync: async (name) => {
    const connection = await openNodeSqlite(name);

    return {
      ...connection,
      getFirstAsync: async (sql, parameters) => {
        if (sql.startsWith("SELECT sqlite_version()")) {
          return { version: "3.50.3", source: "fixture" };
        }

        return connection.getFirstAsync(sql, parameters);
      },
    };
  },
});
