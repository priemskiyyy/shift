import type { SqliteDatabase } from "src/types/SqliteDatabase";

/** Options for `sqlite`. Provider adapters such as `expoSqlite` fill them from their SDK. */
export type SqliteOptions = {
  /** The adapter kind Shift reports in its storage facts, such as `"expo-sqlite"`. */
  kind: string;
  /** Opens one dedicated connection. The engine calls it for every session and closes what it opens. */
  open: () => Promise<SqliteDatabase>;
};
