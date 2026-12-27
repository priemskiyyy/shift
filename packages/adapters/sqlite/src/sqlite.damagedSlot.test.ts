import { Shift, task } from "@priemskiyyy/shift";
import { accepted, createMockRuntime } from "@priemskiyyy/shift/mock";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";

import { nodeSqlite, nodeSqliteQueue } from "src/fakeNodeSqlite.fixture";

test("an enqueue joins a job whose record is damaged, because nobody can say that it expired", async () => {
  const directory = await mkdtemp(join(tmpdir(), "shift-damaged-slot-"));
  const name = join(directory, "queue.db");

  const jobs = new Shift({
    namespace: "damaged-slot",
    runtime: createMockRuntime(),
    queue: nodeSqliteQueue({ sdk: nodeSqlite, database: { name } }),
    tasks: { work: task({ run: () => {} }) },
  });

  try {
    const options = {
      dedupe: { key: ["photos"], mode: "join-pending" },
    } satisfies { dedupe: { key: string[]; mode: "join-pending" } };

    const first = accepted(await jobs.task("work").enqueue(options));

    const connection = await nodeSqlite.openDatabaseAsync(name, {
      useNewConnection: true,
    });

    await connection.runAsync("UPDATE shift_jobs SET record = '{'", []);
    await connection.closeAsync();

    const second = accepted(await jobs.task("work").enqueue(options));

    expect(second.id).toBe(first.id);
  } finally {
    await jobs.dispose();
    await rm(directory, { recursive: true, force: true });
  }
});
