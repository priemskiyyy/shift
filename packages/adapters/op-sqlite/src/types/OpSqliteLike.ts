import type { OpSqliteDatabase } from "src/types/OpSqliteDatabase";

/**
 * The part of `@op-engineering/op-sqlite` the adapter calls. Pass the module
 * itself.
 *
 * @example
 * ```ts
 * import * as OPSQLite from "@op-engineering/op-sqlite";
 *
 * const sdk: OpSqliteLike = OPSQLite;
 * ```
 */
export type OpSqliteLike = {
  open: (options: { name: string; location?: string }) => OpSqliteDatabase;
};
