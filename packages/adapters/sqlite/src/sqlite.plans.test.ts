import type { JobQuery, QueueSession } from "@priemskiyyy/shift/adapter";
import { createSubmission } from "@priemskiyyy/shift/testing";
import { expect, test } from "vitest";

import type { NodeSqliteSdk } from "src/fakeNodeSqlite.fixture";
import type { SqliteValue } from "src/types/SqliteValue";
import { nodeSqlite, nodeSqliteQueue } from "src/fakeNodeSqlite.fixture";
import { database, request } from "src/sqlite.counting.fixture";

// The plan of the SELECT a query issues, from the engine's own EXPLAIN QUERY PLAN, so no timing is involved.
const planOf = async (
  path: string,
  run: (queue: QueueSession) => Promise<object>,
) => {
  const selects: { sql: string; parameters: SqliteValue[] }[] = [];

  const sdk: NodeSqliteSdk = {
    openDatabaseAsync: async (name, options) => {
      const connection = await nodeSqlite.openDatabaseAsync(name, options);

      return {
        ...connection,
        getAllAsync: (sql, parameters) => {
          selects.push({ sql, parameters });

          return connection.getAllAsync(sql, parameters);
        },
        getFirstAsync: (sql, parameters) => {
          selects.push({ sql, parameters });

          return connection.getFirstAsync(sql, parameters);
        },
      };
    },
  };

  const queue = await nodeSqliteQueue({
    sdk,
    database: { name: path },
  }).open(request);

  const connection = await nodeSqlite.openDatabaseAsync(path, {
    useNewConnection: true,
  });

  try {
    selects.length = 0;
    await run(queue);

    const select = selects.find((entry) => entry.sql.includes("shift_jobs"));

    if (select === undefined) {
      throw new Error("The query issued no SELECT.");
    }

    const rows = await connection.getAllAsync(
      `EXPLAIN QUERY PLAN ${select.sql}`,
      select.parameters,
    );

    return rows.map((row) => `${row["detail"]}`).join("\n");
  } finally {
    await connection.closeAsync();
    await queue.close();
  }
};

const query: JobQuery = { limit: 50, order: "newest" };

test("a query for a few states reads each state's own index range instead of walking the namespace", async () =>
  database(async (_open, _log, path) => {
    const plan = await planOf(path, (queue) =>
      queue.queryJobs({ ...query, states: ["queued", "blocked", "running"] }),
    );

    expect(plan).toContain("shift_jobs_oldest");
    expect(plan).not.toContain("sqlite_autoindex_shift_jobs_2");
  }));

test("a query for one owner reads the owner index", async () =>
  database(async (_open, _log, path) => {
    const plan = await planOf(path, (queue) =>
      queue.queryJobs({
        ...query,
        owner: { key: JSON.stringify(["user"]), generation: "one" },
      }),
    );

    expect(plan).toContain("shift_jobs_owner");
  }));

test("a query for a few states returns the same jobs, in order, as one for all of them filtered", async () =>
  database(async (open) => {
    const queue = await open();

    try {
      for (const id of ["a", "b", "c", "d"]) {
        await queue.submit(createSubmission(id));
      }

      const job = await queue.readJob("c");

      if (job === null) {
        throw new Error("Fixture disappeared.");
      }

      await queue.requestCancel({
        job: { id: "b" },
        reason: "test",
        at: 2000,
      });
      await queue.claim({
        job,
        task: job.task,
        at: 2000,
        duration: 60_000,
        runner: { id: "runner" },
        execution: { id: "execution" },
      });

      const ids = async (options: Partial<JobQuery>) =>
        (await queue.queryJobs({ ...query, ...options })).map((j) => j.id);

      expect(await ids({ states: ["queued", "running"] })).toEqual([
        "d",
        "c",
        "a",
      ]);
      expect(
        await ids({ states: ["queued", "running"], order: "oldest" }),
      ).toEqual(["a", "c", "d"]);
      expect(await ids({ states: ["queued", "running"], limit: 2 })).toEqual([
        "d",
        "c",
      ]);
      expect(await ids({ states: ["queued", "running"], after: 3 })).toEqual([
        "a",
      ]);
      expect(await ids({ states: ["cancelled", "running", "queued"] })).toEqual(
        ["d", "c", "b", "a"],
      );
    } finally {
      await queue.close();
    }
  }));

test("retention reads the unpruned jobs through their own index", async () =>
  database(async (_open, _log, path) => {
    const plan = await planOf(path, (queue) =>
      queue.prune({ before: 10, limit: 50, at: 20 }),
    );

    expect(plan).toContain("shift_jobs_unpruned");
  }));

test("a scan walks the ready index and looks its owner up by key", async () =>
  database(async (_open, _log, path) => {
    const plan = await planOf(path, (queue) =>
      queue.queryCandidates({ at: 10, limit: 1 }),
    );

    expect(plan).toContain("SEARCH shift_jobs USING INDEX shift_jobs_ready");
    expect(plan).toMatch(
      /SEARCH shift_owners USING .*INDEX sqlite_autoindex_shift_owners_1 \(namespace=\? AND owner_key=\? AND generation=\?\)/,
    );
    expect(plan).not.toContain("SCAN shift_");
  }));

test("counting the pending jobs reads the state index alone", async () =>
  database(async (_open, _log, path) => {
    const plan = await planOf(path, async (queue) => ({
      pending: await queue.countPending(),
    }));

    expect(plan).toContain("COVERING INDEX shift_jobs_oldest");
  }));
