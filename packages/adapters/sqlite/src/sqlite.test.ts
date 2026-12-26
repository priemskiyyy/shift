import { expect, test } from "vitest";

import type { SqliteDatabase } from "src/types/SqliteDatabase";
import { sqlite } from "src/sqlite";

const idleDatabase: SqliteDatabase = {
  execAsync: async () => {},
  runAsync: async () => ({ changes: 0 }),
  getFirstAsync: async () => null,
  getAllAsync: async () => [],
  closeAsync: async () => {},
};

const request = {
  namespace: "test",
  configuration: {
    concurrency: 1,
    capacity: 1,
    installation: null,
    requireBinding: false,
  },
};

test("creating the adapter opens nothing, and it keeps the options it was given", async () => {
  let opened = 0;
  let swapped = 0;

  const options = {
    kind: "first",
    open: async () => {
      opened += 1;

      return idleDatabase;
    },
  };

  const queue = sqlite(options);

  expect(opened).toBe(0);

  options.kind = "second";

  options.open = async () => {
    swapped += 1;

    return idleDatabase;
  };

  expect(queue.kind).toBe("first");
  await expect(queue.open(request)).rejects.toMatchObject({
    code: "UNAVAILABLE",
  });
  expect({ opened, swapped }).toEqual({ opened: 1, swapped: 0 });
});
