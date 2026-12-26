import type { SqliteRow } from "src/types/SqliteRow";
import type { SqliteValue } from "src/types/SqliteValue";

/**
 * One dedicated SQLite connection, one statement per call. The engine opens it,
 * owns it and closes it; nothing else may share it.
 *
 * @example
 * ```ts
 * const open = async (): Promise<SqliteDatabase> => driver.openDedicated("shift.db");
 * ```
 */
export type SqliteDatabase = {
  execAsync: (sql: string) => Promise<void>;
  runAsync: (
    sql: string,
    parameters: SqliteValue[],
  ) => Promise<{ changes: number }>;
  getFirstAsync: (
    sql: string,
    parameters: SqliteValue[],
  ) => Promise<SqliteRow | null>;
  getAllAsync: (sql: string, parameters: SqliteValue[]) => Promise<SqliteRow[]>;
  closeAsync: () => Promise<void>;
};
