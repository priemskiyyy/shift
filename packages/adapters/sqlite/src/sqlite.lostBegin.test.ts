import { Shift, task } from "@priemskiyyy/shift";
import { accepted, createMockRuntime } from "@priemskiyyy/shift/mock";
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

for (const [journal, engine] of Object.entries({
  wal: walSqlite,
  delete: deleteSqlite,
})) {
  test(`a lost answer to BEGIN does not keep the write lock (${journal})`, async () => {
    const directory = await mkdtemp(join(tmpdir(), "shift-lost-begin-"));
    const name = join(directory, "queue.db");
    let losing = false;
    let opened = 0;

    const sdk: NodeSqliteSdk = {
      openDatabaseAsync: async (path, options) => {
        const connection = await engine.openDatabaseAsync(path, options);

        opened += 1;

        return {
          ...connection,
          execAsync: async (sql) => {
            await connection.execAsync(sql);

            if (losing && sql === "BEGIN IMMEDIATE") {
              losing = false;

              throw new Error("The answer was lost.");
            }
          },
        };
      },
    };

    const createJobs = (from: NodeSqliteSdk) =>
      new Shift({
        namespace: "lost-begin",
        runtime: createMockRuntime(),
        queue: nodeSqliteQueue({ sdk: from, database: { name } }),
        tasks: { work: task({ run: () => {} }) },
      });

    const jobs = createJobs(sdk);
    const other = createJobs(engine);

    try {
      await jobs.ready();
      losing = true;

      const lost = await jobs.task("work").enqueue({ request: { id: "a" } });

      expect(lost).toMatchObject({
        status: "rejected",
        error: { code: "QUEUE_IO" },
      });
      accepted(await jobs.task("work").enqueue({ request: { id: "a" } }));
      accepted(await other.task("work").enqueue({ request: { id: "b" } }));
      // An ordinary refusal of BEGIN is no reason to open the file again.
      expect(opened).toBe(1);

      const page = await jobs.query().read();

      expect(page).toMatchObject({ value: { items: { length: 2 } } });
    } finally {
      await jobs.dispose();
      await other.dispose();
      await rm(directory, { recursive: true, force: true });
    }
  });
}
