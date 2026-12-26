import { createSubmission } from "@priemskiyyy/shift/testing";
import { expect, test } from "vitest";

import { count, database } from "src/sqlite.counting.fixture";

const READ_NAMESPACE = /^SELECT record FROM shift_namespaces/;
const WRITE_NAMESPACE = /^INSERT INTO shift_namespaces/;

test("a submission reads the namespace record once and writes it once", async () =>
  database(async (open, log) => {
    const queue = await open();

    try {
      log.length = 0;
      await queue.submit(createSubmission("one"));

      expect(count(log, READ_NAMESPACE)).toBe(1);
      expect(count(log, WRITE_NAMESPACE)).toBe(1);
    } finally {
      await queue.close();
    }
  }));

test("a claim, an invocation and a settlement each read and write the namespace record once", async () =>
  database(async (open, log) => {
    const queue = await open();

    try {
      await queue.submit(createSubmission("one"));

      const job = await queue.readJob("one");

      if (job === null) {
        throw new Error("Fixture disappeared.");
      }

      log.length = 0;

      const claimed = await queue.claim({
        job,
        task: job.task,
        at: 1000,
        duration: 60_000,
        runner: { id: "runner" },
        execution: { id: "execution" },
      });

      expect(count(log, READ_NAMESPACE)).toBe(1);
      expect(count(log, WRITE_NAMESPACE)).toBe(1);

      if (claimed.status !== "applied") {
        throw new Error("Claim failed.");
      }

      const { lease } = claimed.job.lifecycle;

      log.length = 0;
      await queue.authorizeInvocation({ lease, at: 1001 });

      expect(count(log, READ_NAMESPACE)).toBe(1);
      expect(count(log, WRITE_NAMESPACE)).toBe(1);

      log.length = 0;
      await queue.settle({
        lease,
        at: 1002,
        outcome: { status: "succeeded", output: { kind: "absent" } },
      });

      expect(count(log, READ_NAMESPACE)).toBe(1);
      expect(count(log, WRITE_NAMESPACE)).toBe(1);
    } finally {
      await queue.close();
    }
  }));

test("recovering a known request id commits without touching the namespace record", async () =>
  database(async (open, log) => {
    const queue = await open();

    try {
      await queue.submit(createSubmission("one"));
      log.length = 0;
      await queue.submit(createSubmission("one"));

      expect(count(log, READ_NAMESPACE)).toBe(0);
      expect(count(log, WRITE_NAMESPACE)).toBe(0);
    } finally {
      await queue.close();
    }
  }));
