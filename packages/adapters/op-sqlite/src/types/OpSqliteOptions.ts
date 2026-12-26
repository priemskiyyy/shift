import type { OpSqliteLike } from "src/types/OpSqliteLike";

/** Options for `opSqlite`. */
export type OpSqliteOptions = {
  /** The `@op-engineering/op-sqlite` module. */
  sdk: OpSqliteLike;
  /** The database file and, optionally, the directory it lives in. Every session opens its own connection to it. */
  database: { name: string; location?: string };
};
