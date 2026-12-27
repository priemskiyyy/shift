import { createMockQueue } from "@priemskiyyy/shift/mock";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll } from "vitest";

import type { QueueAdapter } from "@priemskiyyy/shift";
import {
  deleteSqlite,
  nodeSqliteQueue,
  walSqlite,
} from "src/fakeNodeSqlite.fixture";

const directory = mkdtempSync(join(tmpdir(), "shift-laws-"));

afterAll(() => rmSync(directory, { recursive: true, force: true }));

/** Every place where jobs can be kept: in memory, and in a real SQLite file under both journals. */
export const STORES = {
  memory: createMockQueue(),
  wal: nodeSqliteQueue({
    sdk: walSqlite,
    database: { name: join(directory, "wal.db") },
  }),
  delete: nodeSqliteQueue({
    sdk: deleteSqlite,
    database: { name: join(directory, "delete.db") },
  }),
} satisfies Record<string, QueueAdapter>;
