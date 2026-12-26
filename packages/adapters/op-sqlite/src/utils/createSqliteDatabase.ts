import type { SqliteDatabase } from "@priemskiyyy/shift-sqlite";

import type { OpSqliteDatabase } from "src/types/OpSqliteDatabase";
import { getSqliteRow } from "src/utils/getSqliteRow";

export const createSqliteDatabase = (
  database: OpSqliteDatabase,
): SqliteDatabase => ({
  execAsync: async (sql) => {
    await database.execute(sql);
  },
  runAsync: async (sql, parameters) => {
    const result = await database.execute(sql, parameters);

    return { changes: result.rowsAffected };
  },
  getFirstAsync: async (sql, parameters) => {
    const result = await database.execute(sql, parameters);
    const first = result.rows[0];

    if (first === undefined) {
      return null;
    }

    return getSqliteRow(first);
  },
  getAllAsync: async (sql, parameters) => {
    const result = await database.execute(sql, parameters);

    return result.rows.map(getSqliteRow);
  },
  closeAsync: () => database.closeAsync(),
});
