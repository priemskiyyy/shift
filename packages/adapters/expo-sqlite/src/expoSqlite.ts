import type { QueueAdapter } from "@priemskiyyy/shift/adapter";
import { sqlite } from "@priemskiyyy/shift-sqlite";

import type { ExpoSqliteOptions } from "src/types/ExpoSqliteOptions";

/**
 * A durable queue over dedicated Expo SQLite connections that Shift opens, owns
 * and closes itself.
 *
 * @example
 * ```ts
 * import * as SQLite from "expo-sqlite";
 *
 * const queue = expoSqlite({ sdk: SQLite, database: { name: "shift.db" } });
 * ```
 */
export const expoSqlite = (options: ExpoSqliteOptions): QueueAdapter => {
  const { sdk } = options;
  const database = { ...options.database };

  return sqlite({
    kind: "expo-sqlite",
    open: () =>
      sdk.openDatabaseAsync(
        database.name,
        { useNewConnection: true },
        database.directory,
      ),
  });
};
