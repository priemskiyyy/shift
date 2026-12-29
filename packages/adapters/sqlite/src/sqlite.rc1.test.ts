import { Reach } from "@priemskiyyy/reach";
import { createMockNetwork, observed } from "@priemskiyyy/reach/mock";
import { Shift, task } from "@priemskiyyy/shift";
import { accepted, createMockRuntime } from "@priemskiyyy/shift/mock";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";

import { PROTOCOL_1_STATEMENTS } from "src/protocol1.fixture";
import { RC_1_ROWS } from "src/rc1.fixture";
import {
  deleteSqlite,
  nodeSqlite,
  nodeSqliteQueue,
} from "src/fakeNodeSqlite.fixture";

const WRITTEN_AT = 1_700_000_000_000;

const { adapter } = createMockNetwork({
  initial: {
    connection: { status: observed("connected") },
    internet: { status: observed("online") },
  },
});

const open = async () => {
  const directory = await mkdtemp(join(tmpdir(), "shift-rc1-"));
  const name = join(directory, "queue.db");

  const connection = await nodeSqlite.openDatabaseAsync(name, {
    useNewConnection: true,
  });

  for (const statement of [
    ...PROTOCOL_1_STATEMENTS.filter((sql) => sql.startsWith("CREATE")),
    ...RC_1_ROWS,
  ]) {
    await connection.execAsync(statement);
  }

  await connection.closeAsync();

  const runtime = createMockRuntime({ now: WRITTEN_AT });

  let started = () => {};

  const slow = new Promise<void>((resolve) => {
    started = resolve;
  });

  // Every length here is another one than rc.1 wrote, so what a job does shows which one it took.
  const jobs = new Shift({
    namespace: "app-v1",
    queue: nodeSqliteQueue({ sdk: deleteSqlite, database: { name } }),
    runtime,
    network: new Reach({ adapter }),
    retention: { payload: "30d" },
    tasks: {
      retrying: task({
        retry: {
          maxRetries: 5,
          backoff: { initial: "1h", max: "2h", jitter: "none" },
        },
        run: () => {
          throw new Error("Not yet.");
        },
      }),
      asked: task({ run: () => {} }),
      yielding: task({ run: () => {} }),
      later: task({ run: () => {} }),
      slow: task({
        timeout: "9s",
        run: (_input, { signal }) =>
          new Promise<never>((_resolve, reject) => {
            signal.addEventListener("abort", () =>
              reject(new Error("Stopped.")),
            );
            started();
          }),
      }),
      gated: task({ constraints: { network: "online" }, run: () => {} }),
    },
  });

  return {
    jobs,
    runtime,
    slow,
    close: async () => {
      await jobs.dispose();
      await rm(directory, { recursive: true, force: true });
    },
  };
};

const list = async (jobs: Awaited<ReturnType<typeof open>>["jobs"]) => {
  const page = await jobs.query({ limit: 50, order: "oldest" }).read();

  if (page.status !== "ready") {
    throw new Error("The page did not load.");
  }

  return Object.fromEntries(
    page.value.items.map((item) => [item.task.id, item]),
  );
};

test("a job that rc.1 stored starts when rc.1 said, whatever unit it was given", async () => {
  const { jobs, close } = await open();

  const starts = Object.entries(await list(jobs)).map(([id, item]) => [
    id,
    item.timestamps.eligible - WRITTEN_AT,
  ]);

  expect(Object.fromEntries(starts)).toEqual({
    retrying: 4000,
    asked: 30_000,
    yielding: 3_600_000,
    later: 90_000,
    slow: 250,
    gated: 0,
  });
  expect(jobs.diagnostics.get()).toEqual([]);
  await close();
});

test("a request that rc.1 took with an object is the same request with a text", async () => {
  const { jobs, close } = await open();
  const stored = await list(jobs);

  const later = accepted(
    await jobs
      .task("later")
      .enqueue({ request: { id: "r-later" }, timing: { delay: "90s" } }),
  );

  const slow = accepted(
    await jobs
      .task("slow")
      .enqueue({ request: { id: "r-slow" }, timing: { delay: "0.25s" } }),
  );

  expect(later.id).toBe(stored.later?.id);
  expect(slow.id).toBe(stored.slow?.id);
  expect(
    await jobs
      .task("later")
      .enqueue({ request: { id: "r-later" }, timing: { delay: "91s" } }),
  ).toMatchObject({ error: { code: "SUBMISSION_CONFLICT" } });
  await close();
});

test("a job that rc.1 stored keeps its backoff, its timeout and its need for a network", async () => {
  const { jobs, runtime, slow, close } = await open();

  await runtime.advance(4000);

  const run = jobs.run();

  await slow;
  await runtime.advance(5000);
  expect(await run).toMatchObject({ started: 3, succeeded: 1, failed: 2 });

  const after = await list(jobs);

  expect(after.gated).toMatchObject({ state: "succeeded" });
  expect(after.slow).toMatchObject({
    state: "failed",
    error: { code: "TASK_TIMEOUT" },
  });

  const { retrying } = after;

  if (retrying === undefined) {
    throw new Error("The job is gone.");
  }

  // Four seconds, doubled by its second failure.
  expect(retrying.timestamps.eligible - retrying.timestamps.updated).toBe(8000);
  await close();
});
