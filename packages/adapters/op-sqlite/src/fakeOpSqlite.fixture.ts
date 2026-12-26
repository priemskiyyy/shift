import { openNodeSqlite } from "@priemskiyyy/shift-sqlite/testing";

import type { OpSqliteLike } from "src/types/OpSqliteLike";
import type { OpSqliteScalar } from "src/types/OpSqliteScalar";

const toBindable = (parameters: OpSqliteScalar[]) =>
  parameters.map((parameter) => {
    if (typeof parameter === "string" || typeof parameter === "number") {
      return parameter;
    }

    if (parameter === null) {
      return null;
    }

    throw new Error("The fixture binds only text, numbers and null.");
  });

/** An op-sqlite-shaped module over a real node:sqlite database, so conformance runs against real SQL. */
export const createFakeOpSqlite = (): OpSqliteLike => ({
  open: ({ name, location }) => {
    const path = location === undefined ? name : `${location}/${name}`;
    const connection = openNodeSqlite(path);

    return {
      execute: async (query, params = []) => {
        const database = await connection;
        const rows = await database.getAllAsync(query, toBindable(params));

        return { rowsAffected: 0, rows };
      },
      closeAsync: async () => {
        await (await connection).closeAsync();
      },
    };
  },
});
