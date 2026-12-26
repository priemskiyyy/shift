import { createSubmission } from "@priemskiyyy/shift/testing";
import { expect, test } from "vitest";

import { count, database } from "src/sqlite.counting.fixture";

test("recovering an idle queue takes no write lock", async () =>
  database(async (open, log) => {
    const queue = await open();

    try {
      log.length = 0;
      await queue.recover({ at: 2000, limit: 100 });

      expect(count(log, /^BEGIN/)).toBe(0);
    } finally {
      await queue.close();
    }
  }));

test("recovery still takes the write lock when a job is running", async () =>
  database(async (open, log) => {
    const queue = await open();

    try {
      await queue.submit(createSubmission("one"));

      const job = await queue.readJob("one");

      if (job === null) {
        throw new Error("Fixture disappeared.");
      }

      await queue.claim({
        job,
        task: job.task,
        at: 1000,
        duration: 1000,
        runner: { id: "runner" },
        execution: { id: "execution" },
      });
      log.length = 0;
      await queue.recover({ at: 3000, limit: 100 });

      expect(count(log, /^BEGIN IMMEDIATE/)).toBe(1);
      expect((await queue.readJob("one"))?.lifecycle.state).toBe("queued");
    } finally {
      await queue.close();
    }
  }));
