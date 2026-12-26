import { testQueueAdapter } from "@priemskiyyy/shift/testing";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";

import type { NodeSqliteSdk } from "src/fakeNodeSqlite.fixture";
import {
  deleteSqlite,
  nodeSqliteQueue,
  walSqlite,
} from "src/fakeNodeSqlite.fixture";

const request = {
  namespace: "test",
  configuration: {
    concurrency: 2,
    capacity: 100,
    installation: null,
    requireBinding: false,
  },
};

const conform = (
  label: string,
  sdk: NodeSqliteSdk,
  journal: "wal" | "delete",
) =>
  testQueueAdapter({
    test: (name, run) => test(`${label}: ${name}`, run),
    create: async () => {
      const directory = await mkdtemp(join(tmpdir(), "shift-sqlite-"));

      const queue = nodeSqliteQueue({
        sdk,
        database: { name: join(directory, "queue.db") },
      });

      const first = await queue.open(request);
      const second = await queue.open(request);

      expect(first.facts.journal).toBe(journal);
      expect(second.facts.journal).toBe(journal);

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
    isolated: async () => {
      const directory = await mkdtemp(join(tmpdir(), "shift-sqlite-"));

      const queue = nodeSqliteQueue({
        sdk,
        database: { name: join(directory, "queue.db") },
      });

      const first = await queue.open(request);
      const other = await queue.open({ ...request, namespace: "other" });

      return {
        first,
        other,
        dispose: async () => {
          await first.close();
          await other.close();
          await rm(directory, { recursive: true, force: true });
        },
      };
    },
  });

conform("WAL on SQLite 3.53.4 (op-sqlite)", walSqlite, "wal");
conform("DELETE on SQLite 3.50.3 (expo-sqlite)", deleteSqlite, "delete");
