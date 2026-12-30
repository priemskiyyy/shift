import { openNodeSqlite } from "@priemskiyyy/shift-sqlite/testing";

import type { ExpoSqliteLike } from "src/types/ExpoSqliteLike";

type Engine = { version: string; source: string };

/** The SQLite of expo-sqlite 57.0.3, which predates the WAL reset fix, and of 58.0.20, which has it. */
export const ENGINES = Object.freeze({
  57: {
    version: "3.50.3",
    source:
      "2025-07-17 13:25:10 3ce993b8657d6d9deda380a93cdd6404a8c8ba1b185b2bc423703e41ae5f2543",
  },
  58: {
    version: "3.53.3",
    source:
      "2026-06-26 20:14:12 d4c0e51e4aeb96955b99185ab9cde75c339e2c29c3f3f12428d364a10d782c62",
  },
});

/** An expo-sqlite-shaped module over a real node:sqlite database, which reports the SQLite it is given. */
export const createFakeExpoSqlite = (engine: Engine): ExpoSqliteLike => ({
  openDatabaseAsync: async (name) => {
    const connection = await openNodeSqlite(name);

    return {
      ...connection,
      getFirstAsync: async (sql, parameters) => {
        if (sql.startsWith("SELECT sqlite_version()")) {
          return { ...engine };
        }

        return connection.getFirstAsync(sql, parameters);
      },
    };
  },
});
