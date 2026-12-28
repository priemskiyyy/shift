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
export const withSqliteEngine = (
  sdk: NodeSqliteSdk,
  engine: { version: string; source: string },
): NodeSqliteSdk => ({
  openDatabaseAsync: async (name, options) => {
    const connection = await sdk.openDatabaseAsync(name, options);

    return {
      ...connection,
      getFirstAsync: async (sql, parameters) => {
        if (sql.startsWith("SELECT sqlite_version()")) {
          return engine;
        }

        return connection.getFirstAsync(sql, parameters);
      },
    };
  },
});

/** The SQLite bundled with op-sqlite 18: it contains the WAL reset fix. */
export const walSqlite = withSqliteEngine(nodeSqlite, {
  version: "3.53.4",
  source:
    "2026-07-24 19:02:57 bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc",
});

/** The SQLite bundled with expo-sqlite 57.0.3 predates the WAL reset fix, so devices run in DELETE mode. */
export const deleteSqlite = withSqliteEngine(nodeSqlite, {
  version: "3.50.3",
  source:
    "2025-07-17 13:25:10 3ce993b8657d6d9deda380a93cdd6404a8c8ba1b185b2bc423703e41ae5f2543",
});
