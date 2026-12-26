import type { QueueAdapter } from "@priemskiyyy/shift/adapter";
import { sqlite } from "@priemskiyyy/shift-sqlite";

import type { OpSqliteOptions } from "src/types/OpSqliteOptions";
import { createSqliteDatabase } from "src/utils/createSqliteDatabase";

/**
 * A durable queue over dedicated op-sqlite connections. op-sqlite bundles a
 * recent SQLite, so the engine selects WAL on device.
 *
 * @example
 * ```ts
 * import * as OPSQLite from "@op-engineering/op-sqlite";
 *
 * const queue = opSqlite({ sdk: OPSQLite, database: { name: "shift.db" } });
 * ```
 */
export const opSqlite = (options: OpSqliteOptions): QueueAdapter => {
  const { sdk } = options;
  const database = { ...options.database };

  return sqlite({
    kind: "op-sqlite",
    open: async () => createSqliteDatabase(sdk.open(database)),
  });
};
