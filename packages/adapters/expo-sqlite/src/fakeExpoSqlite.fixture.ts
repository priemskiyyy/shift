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
          return {
            version: "3.50.3",
            source:
              "2025-07-17 13:25:10 3ce993b8657d6d9deda380a93cdd6404a8c8ba1b185b2bc423703e41ae5f2543",
          };
        }

        return connection.getFirstAsync(sql, parameters);
      },
    };
  },
});
