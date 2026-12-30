import { testQueueAdapter } from "@priemskiyyy/shift/testing";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

import { expoSqlite } from "src/expoSqlite";
import { createFakeExpoSqlite, ENGINES } from "src/fakeExpoSqlite.fixture";

const request = {
  namespace: "test",
  configuration: {
    concurrency: 2,
    capacity: 100,
    installation: null,
    requireBinding: false,
  },
};

const openQueue = (sdk: 57 | 58, name: string) =>
  expoSqlite({
    sdk: createFakeExpoSqlite(ENGINES[sdk]),
    database: { name },
  }).open(request);

const conform = (sdk: 57 | 58, journal: "delete" | "wal") =>
  describe(`Expo SDK ${sdk}`, () => {
    testQueueAdapter({
      test,
      create: async () => {
        const directory = await mkdtemp(join(tmpdir(), "shift-expo-sqlite-"));
        const name = join(directory, "queue.db");
        const first = await openQueue(sdk, name);
        const second = await openQueue(sdk, name);

        expect(first.facts.journal).toBe(journal);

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
  });

conform(57, "delete");
conform(58, "wal");

test("a queue of SDK 57 opens on 58, and one of 58 is refused on 57", async () => {
  const directory = await mkdtemp(join(tmpdir(), "shift-expo-sqlite-"));
  const name = join(directory, "queue.db");

  const before = await openQueue(57, name);

  await before.close();

  const after = await openQueue(58, name);

  expect(after.facts.journal).toBe("wal");
  await after.close();

  await expect(openQueue(57, name)).rejects.toMatchObject({
    code: "UNSUPPORTED_VERSION",
  });
  await rm(directory, { recursive: true, force: true });
});
