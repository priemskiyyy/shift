import { expect, test } from "vitest";

import { nodeSqlite } from "src/fakeNodeSqlite.fixture";
import { count, database } from "src/sqlite.counting.fixture";

test("opening an existing database creates nothing and does not re-enter its journal mode", async () =>
  database(async (open, log) => {
    await (await open()).close();
    log.length = 0;

    const queue = await open();

    try {
      expect(count(log, /^(CREATE|INSERT OR IGNORE)/)).toBe(0);
      expect(count(log, /^PRAGMA journal_mode = /)).toBe(0);
      expect(log.length).toBeLessThan(16);
    } finally {
      await queue.close();
    }
  }));

test("opening a database that lacks an index creates it", async () =>
  database(async (open, _log, path) => {
    await (await open()).close();

    const connection = await nodeSqlite.openDatabaseAsync(path, {
      useNewConnection: true,
    });

    try {
      await connection.execAsync("DROP INDEX shift_jobs_ready");

      const queue = await open();

      try {
        expect(
          await connection.getFirstAsync(
            "SELECT name FROM sqlite_master WHERE name = 'shift_jobs_ready'",
            [],
          ),
        ).toEqual({ name: "shift_jobs_ready" });
      } finally {
        await queue.close();
      }
    } finally {
      await connection.closeAsync();
    }
  }));

test("opening a database from before the index change drops the old indexes and creates the new one", async () =>
  database(async (open, _log, path) => {
    await (await open()).close();

    const connection = await nodeSqlite.openDatabaseAsync(path, {
      useNewConnection: true,
    });

    const indexes = async () =>
      (
        await connection.getAllAsync(
          "SELECT name FROM sqlite_master WHERE name IN ('shift_jobs_leases', 'shift_jobs_settled', 'shift_jobs_unpruned') ORDER BY name",
          [],
        )
      ).map((row) => row["name"]);

    try {
      await connection.execAsync("DROP INDEX shift_jobs_unpruned");
      await connection.execAsync(
        "CREATE INDEX shift_jobs_leases ON shift_jobs(namespace, state, lease_expires)",
      );
      await connection.execAsync(
        "CREATE INDEX shift_jobs_settled ON shift_jobs(namespace, payload, settled)",
      );
      expect(await indexes()).toEqual([
        "shift_jobs_leases",
        "shift_jobs_settled",
      ]);

      await (await open()).close();
      expect(await indexes()).toEqual(["shift_jobs_unpruned"]);
    } finally {
      await connection.closeAsync();
    }
  }));
