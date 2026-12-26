import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";

import type { NodeSqliteSdk } from "src/fakeNodeSqlite.fixture";
import { nodeSqliteQueue, walSqlite } from "src/fakeNodeSqlite.fixture";

const request = {
  namespace: "journal",
  configuration: {
    concurrency: 1,
    capacity: 10,
    installation: null,
    requireBinding: false,
  },
};

const database = async (operation: (path: string) => Promise<void>) => {
  const directory = await mkdtemp(join(tmpdir(), "shift-journal-"));

  try {
    await operation(join(directory, "queue.db"));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
};

/** Fails `PRAGMA journal_mode = wal` a number of times; `switchFirst` lets the failing call switch the file first, as a competing connection would. */
const failingSwitch = (failures: number, switchFirst: boolean) => {
  let attempts = 0;

  const sdk: NodeSqliteSdk = {
    openDatabaseAsync: async (name, options) => {
      const connection = await walSqlite.openDatabaseAsync(name, options);

      return {
        ...connection,
        execAsync: async (sql) => {
          if (sql === "PRAGMA journal_mode = wal") {
            attempts += 1;

            if (attempts <= failures) {
              if (switchFirst) {
                await connection.execAsync(sql);
              }

              throw new Error("database is locked");
            }
          }

          await connection.execAsync(sql);
        },
      };
    },
  };

  return { sdk, attempts: () => attempts };
};

test("a journal switch that another connection already made is accepted without retrying", async () =>
  database(async (path) => {
    const { sdk, attempts } = failingSwitch(1, true);

    const session = await nodeSqliteQueue({
      sdk,
      database: { name: path },
    }).open(request);

    try {
      expect(session.facts.journal).toBe("wal");
      expect(attempts()).toBe(1);
    } finally {
      await session.close();
    }
  }));

test("a journal switch that fails transiently is retried until it holds", async () =>
  database(async (path) => {
    const { sdk, attempts } = failingSwitch(2, false);

    const session = await nodeSqliteQueue({
      sdk,
      database: { name: path },
    }).open(request);

    try {
      expect(session.facts.journal).toBe("wal");
      expect(attempts()).toBe(3);
    } finally {
      await session.close();
    }
  }));

test("a journal switch that never succeeds gives up after three attempts with the driver error", async () =>
  database(async (path) => {
    const { sdk, attempts } = failingSwitch(Number.POSITIVE_INFINITY, false);

    await expect(
      nodeSqliteQueue({ sdk, database: { name: path } }).open(request),
    ).rejects.toThrow("database is locked");
    expect(attempts()).toBe(3);
  }));
