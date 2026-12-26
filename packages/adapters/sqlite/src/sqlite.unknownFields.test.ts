import { Shift, task } from "@priemskiyyy/shift";
import { accepted, createMockRuntime } from "@priemskiyyy/shift/mock";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";

import {
  deleteSqlite,
  nodeSqlite,
  nodeSqliteQueue,
} from "src/fakeNodeSqlite.fixture";

test("a stored job with a field this release does not know is skipped and kept as written, never rewritten without it", async () => {
  const directory = await mkdtemp(join(tmpdir(), "shift-unknown-"));
  const path = join(directory, "queue.db");

  const jobs = new Shift({
    namespace: "unknown",
    queue: nodeSqliteQueue({ sdk: deleteSqlite, database: { name: path } }),
    runtime: createMockRuntime(),
    tasks: { work: task({ run: () => {} }) },
  });

  const raw = await nodeSqlite.openDatabaseAsync(path, {
    useNewConnection: true,
  });

  try {
    const queued = accepted(await jobs.task("work").enqueue());

    await raw.runAsync(
      "UPDATE shift_jobs SET record = json_set(record, '$.timestamps.deadline', 123) WHERE id = ?",
      [queued.id],
    );

    const written = await raw.getFirstAsync(
      "SELECT record FROM shift_jobs WHERE id = ?",
      [queued.id],
    );

    expect(await jobs.run()).toMatchObject({ started: 0 });
    expect(
      await raw.getFirstAsync("SELECT record FROM shift_jobs WHERE id = ?", [
        queued.id,
      ]),
    ).toEqual(written);
    expect(jobs.diagnostics.get()).toContainEqual(
      expect.objectContaining({ code: "UNREADABLE_QUEUE_ROW" }),
    );
  } finally {
    await raw.closeAsync();
    await jobs.dispose();
    await rm(directory, { recursive: true, force: true });
  }
});
