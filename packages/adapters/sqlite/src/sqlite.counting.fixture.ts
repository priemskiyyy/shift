import type { QueueSession } from "@priemskiyyy/shift/adapter";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { NodeSqliteSdk } from "src/fakeNodeSqlite.fixture";
import { nodeSqlite, nodeSqliteQueue } from "src/fakeNodeSqlite.fixture";

export const request = {
  namespace: "statements",
  configuration: {
    concurrency: 2,
    capacity: 100,
    installation: null,
    requireBinding: false,
  },
};

// Every driver call is a round trip over the native bridge, so the number of statements a command issues is its cost.
export const counting = (log: string[]): NodeSqliteSdk => ({
  openDatabaseAsync: async (name, options) => {
    const connection = await nodeSqlite.openDatabaseAsync(name, options);

    return {
      execAsync: (sql) => {
        log.push(sql);

        return connection.execAsync(sql);
      },
      runAsync: (sql, parameters) => {
        log.push(sql);

        return connection.runAsync(sql, parameters);
      },
      getFirstAsync: (sql, parameters) => {
        log.push(sql);

        return connection.getFirstAsync(sql, parameters);
      },
      getAllAsync: (sql, parameters) => {
        log.push(sql);

        return connection.getAllAsync(sql, parameters);
      },
      closeAsync: () => connection.closeAsync(),
    };
  },
});

export const database = async (
  operation: (
    open: () => Promise<QueueSession>,
    log: string[],
    path: string,
  ) => Promise<void>,
) => {
  const directory = await mkdtemp(join(tmpdir(), "shift-statements-"));
  const log: string[] = [];

  const path = join(directory, "queue.db");

  const open = () =>
    nodeSqliteQueue({
      sdk: counting(log),
      database: { name: path },
    }).open(request);

  try {
    await operation(open, log, path);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
};

export const count = (log: string[], pattern: RegExp) =>
  log.filter((sql) => pattern.test(sql)).length;
