import { expect, test } from "vitest";

import type { OpSqliteDatabase } from "src/types/OpSqliteDatabase";
import { opSqlite } from "src/opSqlite";
import { createSqliteDatabase } from "src/utils/createSqliteDatabase";

const request = {
  namespace: "test",
  configuration: {
    concurrency: 1,
    capacity: 1,
    installation: null,
    requireBinding: false,
  },
};

test("every session opens its own connection with the configured name and location", async () => {
  const opened: Array<{ name: string; location: string | undefined }> = [];

  const queue = opSqlite({
    database: { name: "shift.db", location: "/data" },
    sdk: {
      open: ({ name, location }) => {
        opened.push({ name, location });

        return {
          execute: async () => ({ rowsAffected: 0, rows: [] }),
          closeAsync: async () => {},
        };
      },
    },
  });

  expect(queue.kind).toBe("op-sqlite");
  await expect(queue.open(request)).rejects.toMatchObject({
    code: "UNAVAILABLE",
  });
  expect(opened).toEqual([{ name: "shift.db", location: "/data" }]);
});

test("a location that is not set is not handed over", async () => {
  const opened: string[][] = [];

  // What an application without exactOptionalPropertyTypes writes: `location: isIos ? directory : undefined`.
  const database: { name: string } = Object.assign(
    { name: "shift.db" },
    { location: undefined },
  );

  const queue = opSqlite({
    database,
    sdk: {
      open: (options) => {
        opened.push(Object.keys(options));

        throw new Error("closed");
      },
    },
  });

  await expect(queue.open(request)).rejects.toThrow("closed");
  expect(opened).toEqual([["name"]]);
});

test("rows keep text, numbers and null and reject values the queue never stores", async () => {
  const database: OpSqliteDatabase = {
    execute: async (query) => {
      if (query === "blob") {
        return { rowsAffected: 0, rows: [{ value: new ArrayBuffer(1) }] };
      }

      return {
        rowsAffected: 3,
        rows: [{ record: "{}", count: 2, missing: null }],
      };
    },
    closeAsync: async () => {},
  };

  const connection = createSqliteDatabase(database);

  expect(await connection.getFirstAsync("rows", [])).toEqual({
    record: "{}",
    count: 2,
    missing: null,
  });
  expect(await connection.runAsync("write", [])).toEqual({ changes: 3 });
  await expect(connection.getAllAsync("blob", [])).rejects.toMatchObject({
    code: "PROTOCOL",
  });
});
