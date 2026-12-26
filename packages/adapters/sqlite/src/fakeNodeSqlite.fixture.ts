import type { SqliteDatabase } from "src/types/SqliteDatabase";
import { sqlite } from "src/sqlite";
import { openNodeSqlite } from "src/testing/openNodeSqlite";

/** The shape tests wrap to inject faults around a real node:sqlite connection. */
export type NodeSqliteSdk = {
  openDatabaseAsync: (
    name: string,
    options: { useNewConnection: true },
  ) => Promise<SqliteDatabase>;
};

export const nodeSqliteQueue = (options: {
  sdk: NodeSqliteSdk;
  database: { name: string };
}) => {
  const { sdk } = options;
  const { name } = options.database;

  return sqlite({
    kind: "node-sqlite",
    open: () => sdk.openDatabaseAsync(name, { useNewConnection: true }),
  });
};

export const nodeSqlite: NodeSqliteSdk = {
  openDatabaseAsync: (name) => openNodeSqlite(name),
};

/**
 * Reports a chosen SQLite version over a real connection. The journal the
 * engine picks depends on the version, so tests must not depend on the one
 * Node bundles.
 */
export const withSqliteVersion = (
  sdk: NodeSqliteSdk,
  version: string,
): NodeSqliteSdk => ({
  openDatabaseAsync: async (name, options) => {
    const connection = await sdk.openDatabaseAsync(name, options);

    return {
      ...connection,
      getFirstAsync: async (sql, parameters) => {
        if (sql.startsWith("SELECT sqlite_version()")) {
          return { version, source: "fixture" };
        }

        return connection.getFirstAsync(sql, parameters);
      },
    };
  },
});

/** The SQLite bundled with op-sqlite 18: it contains the WAL reset fix. */
export const walSqlite = withSqliteVersion(nodeSqlite, "3.53.4");

/** The SQLite bundled with expo-sqlite 57.0.3 predates the WAL reset fix, so devices run in DELETE mode. */
export const deleteSqlite = withSqliteVersion(nodeSqlite, "3.50.3");
