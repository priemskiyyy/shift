import type { OpSqliteScalar } from "src/types/OpSqliteScalar";

/** The connection methods the adapter calls on an op-sqlite database. */
export type OpSqliteDatabase = {
  execute: (
    query: string,
    params?: OpSqliteScalar[],
  ) => Promise<{
    rowsAffected: number;
    rows: Array<Record<string, OpSqliteScalar>>;
  }>;
  closeAsync: () => Promise<void>;
};
