import type { SqliteDatabase } from "@priemskiyyy/shift-sqlite";
import { expect, test } from "vitest";

import { expoSqlite } from "src/expoSqlite";

const closedDatabase: SqliteDatabase = {
  execAsync: async () => {},
  runAsync: async () => ({ changes: 0 }),
  getFirstAsync: async () => null,
  getAllAsync: async () => [],
  closeAsync: async () => {},
};

test("every session asks the SDK for its own dedicated connection under the configured name", async () => {
  const opened: Array<{
    name: string;
    dedicated: boolean;
    directory: string | undefined;
  }> = [];

  const database = { name: "shift.db", directory: "/group/shared" };

  const queue = expoSqlite({
    database,
    sdk: {
      openDatabaseAsync: async (name, options, directory) => {
        opened.push({ name, dedicated: options.useNewConnection, directory });

        return closedDatabase;
      },
    },
  });

  database.name = "changed.db";
  database.directory = "/elsewhere";

  expect(queue.kind).toBe("expo-sqlite");
  await expect(
    queue.open({
      namespace: "test",
      configuration: {
        concurrency: 1,
        capacity: 1,
        installation: null,
        requireBinding: false,
      },
    }),
  ).rejects.toMatchObject({ code: "UNAVAILABLE" });
  expect(opened).toEqual([
    { name: "shift.db", dedicated: true, directory: "/group/shared" },
  ]);
});
