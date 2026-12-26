import { expect, test } from "vitest";

import type { QueueOpenRequest } from "src/types/QueueOpenRequest";
import { accepted } from "src/mock/accepted";
import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

const reads: { jobs: string[]; owners: string[]; queries: number } = {
  jobs: [],
  owners: [],
  queries: 0,
};

// Counts the storage reads a handle makes, so a test can tell a reload from a skipped one.
const countingQueue = () => {
  const queue = createMockQueue();

  reads.jobs = [];
  reads.owners = [];
  reads.queries = 0;

  return {
    ...queue,
    open: async (request: QueueOpenRequest) => {
      const session = await queue.open(request);
      const { readJob, readOwner, queryJobs } = session;

      session.readJob = (id, name) => {
        reads.jobs.push(id);

        return readJob(id, name);
      };

      session.readOwner = (owner) => {
        reads.owners.push(owner.generation);

        return readOwner(owner);
      };

      session.queryJobs = (query) => {
        reads.queries += 1;

        return queryJobs(query);
      };

      return session;
    },
  };
};

const create = () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "notifications",
    runtime,
    queue: countingQueue(),
    tasks: {
      work: task({ run: () => {} }),
      owned: task({ owned: true, run: () => {} }),
    },
  });

  return { runtime, jobs };
};

test("a commit to another job does not reload a subscribed job handle, and a commit to its own job does", async () => {
  const { runtime, jobs } = create();
  const first = accepted(await jobs.task("work").enqueue());
  const second = accepted(await jobs.task("work").enqueue());
  const unsubscribe = first.subscribe(() => {});

  await runtime.advance(0);
  reads.jobs = [];

  await second.cancel();
  await runtime.advance(0);

  expect(reads.jobs).not.toContain(first.id);

  await first.cancel();
  await runtime.advance(0);

  expect(reads.jobs).toContain(first.id);
  expect(first.get()).toMatchObject({
    status: "ready",
    value: { state: "cancelled" },
  });
  unsubscribe();
  await jobs.dispose();
});

test("a commit that writes no job does not reload a subscribed query", async () => {
  const { runtime, jobs } = create();
  const unsubscribe = jobs.query().subscribe(() => {});

  await runtime.advance(0);

  const before = reads.queries;

  await jobs.owners.activate({ key: ["a"], generation: "one" });
  await runtime.advance(0);

  expect(reads.queries).toBe(before);

  accepted(await jobs.task("work").enqueue());
  await runtime.advance(0);

  expect(reads.queries).toBeGreaterThan(before);
  unsubscribe();
  await jobs.dispose();
});

test("an owner handle reloads only for its own generation", async () => {
  const { runtime, jobs } = create();
  const mine = await jobs.owners.activate({ key: ["a"], generation: "mine" });
  const other = await jobs.owners.activate({ key: ["b"], generation: "other" });
  const unsubscribe = mine.subscribe(() => {});

  await runtime.advance(0);
  reads.owners = [];

  await other.pause();
  await runtime.advance(0);

  expect(reads.owners).not.toContain("mine");

  await mine.pause();
  await runtime.advance(0);

  expect(reads.owners).toContain("mine");
  unsubscribe();
  await jobs.dispose();
});
