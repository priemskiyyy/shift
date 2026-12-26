import type { QueueAdapter } from "@priemskiyyy/shift/adapter";
import { QueueSession } from "@priemskiyyy/shift/adapter";

import type { SqliteOptions } from "src/types/SqliteOptions";
import { SQLITE_CAPABILITIES } from "src/utils/constants/capabilities";
import { createTransaction } from "src/utils/createTransaction";
import { SqliteConnection } from "src/utils/SqliteConnection";

/**
 * A durable queue over dedicated SQLite connections that Shift opens, owns and
 * closes itself. Provider adapters such as `expoSqlite` supply `open`.
 *
 * @example
 * ```ts
 * const queue = sqlite({ kind: "my-driver", open });
 * ```
 */
export const sqlite = (options: SqliteOptions): QueueAdapter => {
  const configuration = { ...options };

  return {
    kind: configuration.kind,
    capabilities: SQLITE_CAPABILITIES,
    open: async (request) => {
      const owner = new SqliteConnection(configuration);
      const facts = await owner.open();

      return QueueSession.open(
        {
          facts: Object.freeze(facts),
          read: (operation) =>
            owner.read((connection) =>
              operation(createTransaction(connection, request.namespace)),
            ),
          transaction: (operation) =>
            owner.transaction((connection) =>
              operation(createTransaction(connection, request.namespace)),
            ),
          close: owner.close,
        },
        request,
      );
    },
  };
};
