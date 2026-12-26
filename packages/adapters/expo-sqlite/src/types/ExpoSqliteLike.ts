import type { SqliteDatabase } from "@priemskiyyy/shift-sqlite";

/**
 * The part of `expo-sqlite` the adapter calls. Pass the module itself.
 *
 * @example
 * ```ts
 * import * as SQLite from "expo-sqlite";
 *
 * const sdk: ExpoSqliteLike = SQLite;
 * ```
 */
export type ExpoSqliteLike = {
  openDatabaseAsync: (
    name: string,
    options: { useNewConnection: true },
    directory?: string,
  ) => Promise<SqliteDatabase>;
};
