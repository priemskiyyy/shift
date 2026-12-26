import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";

import type { NodeSqliteSdk } from "src/fakeNodeSqlite.fixture";
import {
  deleteSqlite,
  nodeSqlite,
  nodeSqliteQueue,
  walSqlite,
} from "src/fakeNodeSqlite.fixture";

const request = (namespace: string) => ({
  namespace,
  configuration: {
    concurrency: 1,
    capacity: 10,
    installation: null,
    requireBinding: false,
  },
});

const database = async (operation: (path: string) => Promise<void>) => {
  const directory = await mkdtemp(join(tmpdir(), "shift-compatibility-"));

  try {
    await operation(join(directory, "queue.db"));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
};

const raw = (path: string) =>
  nodeSqlite.openDatabaseAsync(path, { useNewConnection: true });

test("a newer protocol stamped after the version check but before a schema repair transaction is still refused", async () =>
  database(async (path) => {
    await (
      await nodeSqliteQueue({
        sdk: nodeSqlite,
        database: { name: path },
      }).open(request("first"))
    ).close();

    const other = await raw(path);
    let stamped = false;

    // A missing index is the one reason an open of a complete protocol 1 file writes schema at all.
    await other.execAsync("DROP INDEX shift_jobs_task");

    const sdk: NodeSqliteSdk = {
      openDatabaseAsync: async (name, options) => {
        const connection = await nodeSqlite.openDatabaseAsync(name, options);

        return {
          ...connection,
          execAsync: async (sql) => {
            if (sql === "BEGIN IMMEDIATE" && !stamped) {
              stamped = true;
              await other.runAsync("UPDATE shift_schema SET version = 2", []);
            }

            await connection.execAsync(sql);
          },
        };
      },
    };

    try {
      await expect(
        nodeSqliteQueue({ sdk, database: { name: path } }).open(
          request("second"),
        ),
      ).rejects.toMatchObject({ code: "UNSUPPORTED_VERSION" });
      expect(stamped).toBe(true);
      expect(
        await other.getAllAsync("SELECT namespace FROM shift_namespaces", []),
      ).toEqual([{ namespace: "first" }]);
    } finally {
      await other.closeAsync();
    }
  }));

test("a newer database is refused with both protocol versions named and its file is left byte for byte unchanged, even where WAL would be chosen", async () =>
  database(async (path) => {
    await (
      await nodeSqliteQueue({
        sdk: deleteSqlite,
        database: { name: path },
      }).open(request("first"))
    ).close();

    const other = await raw(path);

    await other.runAsync("UPDATE shift_schema SET version = 2", []);
    await other.closeAsync();

    const before = await readFile(path);
    const files = await readdir(join(path, ".."));

    await expect(
      nodeSqliteQueue({ sdk: walSqlite, database: { name: path } }).open(
        request("first"),
      ),
    ).rejects.toMatchObject({
      code: "UNSUPPORTED_VERSION",
      message: expect.stringContaining("protocol 2"),
    });
    expect((await readFile(path)).equals(before)).toBe(true);
    expect(await readdir(join(path, ".."))).toEqual(files);
  }));
