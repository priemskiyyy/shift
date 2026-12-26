import { Shift, task } from "@priemskiyyy/shift";
import { accepted, createMockRuntime } from "@priemskiyyy/shift/mock";
import { createSubmission } from "@priemskiyyy/shift/testing";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { z } from "zod";

import type { NodeSqliteSdk } from "src/fakeNodeSqlite.fixture";
import { nodeSqlite, nodeSqliteQueue } from "src/fakeNodeSqlite.fixture";

const database = async (operation: (path: string) => Promise<void>) => {
  const directory = await mkdtemp(join(tmpdir(), "shift-robustness-"));

  try {
    await operation(join(directory, "queue.db"));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
};

test("input, checkpoint and output with a constructor key stay readable and runnable", async () =>
  database(async (path) => {
    const car = z.object({ constructor: z.string() });

    const jobs = new Shift({
      namespace: "constructor-key",
      queue: nodeSqliteQueue({ sdk: nodeSqlite, database: { name: path } }),
      runtime: createMockRuntime(),
      tasks: {
        drive: task({
          input: car,
          checkpoint: car,
          output: car,
          run: async (input, context) => {
            await context.saveCheckpoint(input);

            return input;
          },
        }),
      },
    });

    try {
      const job = accepted(
        await jobs.task("drive").enqueue({ constructor: "Ferrari" }),
      );

      expect(await jobs.run()).toMatchObject({ succeeded: 1, remaining: 0 });
      expect(await job.read()).toMatchObject({
        status: "ready",
        value: { state: "succeeded", output: { constructor: "Ferrari" } },
      });
      expect(jobs.diagnostics.get()).toEqual([]);
    } finally {
      await jobs.dispose();
    }
  }));

test("the next candidate is one ordered index seek per waiting state, never a scan of the table", async () =>
  database(async (path) => {
    const statements: string[] = [];

    const sdk: NodeSqliteSdk = {
      openDatabaseAsync: async (name, options) => {
        const connection = await nodeSqlite.openDatabaseAsync(name, options);

        return {
          ...connection,
          getAllAsync: async (sql, parameters) => {
            statements.push(sql);

            return connection.getAllAsync(sql, parameters);
          },
        };
      },
    };

    const queue = nodeSqliteQueue({ sdk, database: { name: path } });

    const session = await queue.open({
      namespace: "candidates",
      configuration: {
        concurrency: 1,
        capacity: 100,
        installation: null,
        requireBinding: false,
      },
    });

    const inspector = await nodeSqlite.openDatabaseAsync(path, {
      useNewConnection: true,
    });

    try {
      await session.submit(createSubmission("waiting"));

      statements.length = 0;
      await session.queryCandidates({ at: 0, limit: 1 });

      const sql = statements.find((statement) =>
        statement.includes("UNION ALL"),
      );

      if (sql === undefined) {
        throw new Error("No candidate statement was issued.");
      }

      const plan = JSON.stringify(
        await inspector.getAllAsync(`EXPLAIN QUERY PLAN ${sql}`, [
          "candidates",
          "queued",
          0,
          1,
          "candidates",
          "blocked",
          0,
          1,
          1,
        ]),
      );

      // One ordered seek per state; a scan of the table would be O(waiting) for every claim.
      expect(plan).not.toContain("SCAN shift_jobs");
      expect(plan.split("shift_jobs_ready").length - 1).toBe(2);
    } finally {
      await inspector.closeAsync();
      await session.close();
    }
  }));
