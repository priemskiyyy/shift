import { testQueueAdapter } from "@priemskiyyy/shift/testing";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";

import { expoSqlite } from "src/expoSqlite";
import { createFakeExpoSqlite } from "src/fakeExpoSqlite.fixture";

const request = {
  namespace: "test",
  configuration: {
    concurrency: 2,
    capacity: 100,
    installation: null,
    requireBinding: false,
  },
};

testQueueAdapter({
  test,
  create: async () => {
    const directory = await mkdtemp(join(tmpdir(), "shift-expo-sqlite-"));

    const queue = expoSqlite({
      sdk: createFakeExpoSqlite(),
      database: { name: join(directory, "queue.db") },
    });

    const first = await queue.open(request);
    const second = await queue.open(request);

    expect(first.facts.journal).toBe("delete");

    return {
      first,
      second,
      dispose: async () => {
        await first.close();
        await second.close();
        await rm(directory, { recursive: true, force: true });
      },
    };
  },
});
