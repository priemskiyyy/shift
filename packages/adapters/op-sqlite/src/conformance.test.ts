import { testQueueAdapter } from "@priemskiyyy/shift/testing";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { test } from "vitest";

import { createFakeOpSqlite } from "src/fakeOpSqlite.fixture";
import { opSqlite } from "src/opSqlite";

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
    const directory = await mkdtemp(`${tmpdir()}/shift-op-sqlite-`);

    const queue = opSqlite({
      sdk: createFakeOpSqlite(),
      database: { name: "queue.db", location: directory },
    });

    const first = await queue.open(request);
    const second = await queue.open(request);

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
