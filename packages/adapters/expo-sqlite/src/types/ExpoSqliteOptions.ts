import type { ExpoSqliteLike } from "src/types/ExpoSqliteLike";

/** Options for `expoSqlite`. */
export type ExpoSqliteOptions = {
  /** The `expo-sqlite` module. */
  sdk: ExpoSqliteLike;
  /** The database file and, optionally, the directory it lives in, such as an iOS App Group container. Every session opens its own dedicated connection to it. */
  database: { name: string; directory?: string };
};
