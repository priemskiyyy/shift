import { Shift, task } from "@priemskiyyy/shift";
import { accepted, createMockRuntime } from "@priemskiyyy/shift/mock";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { z } from "zod";

import { PROTOCOL_1_STATEMENTS } from "src/protocol1.fixture";
import {
  deleteSqlite,
  nodeSqlite,
  nodeSqliteQueue,
} from "src/fakeNodeSqlite.fixture";

// The fixture's running job holds a lease that expired at 1_700_000_070_000.
const OPENED_AT = 1_700_000_100_000;

const database = async (
  operation: (path: string) => Promise<void>,
): Promise<void> => {
  const directory = await mkdtemp(join(tmpdir(), "shift-protocol1-"));
  const path = join(directory, "queue.db");

  const connection = await nodeSqlite.openDatabaseAsync(path, {
    useNewConnection: true,
  });

  try {
    for (const statement of PROTOCOL_1_STATEMENTS) {
      await connection.execAsync(statement);
    }
  } finally {
    await connection.closeAsync();
  }

  try {
    await operation(path);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
};

const open = (path: string) => {
  const resumed: Array<number | undefined> = [];
  const runtime = createMockRuntime({ now: OPENED_AT });

  const jobs = new Shift({
    namespace: "app-v1",
    queue: nodeSqliteQueue({ sdk: deleteSqlite, database: { name: path } }),
    runtime,
    limits: { concurrency: 3, capacity: 50 },
    tasks: {
      ok: task({
        input: z.object({ collection: z.string() }),
        output: z.object({ pages: z.number() }),
        run: () => ({ pages: 3 }),
      }),
      hold: task({
        input: z.object({ collection: z.string() }),
        checkpoint: z.object({ page: z.number() }),
        run: (_input, context) => {
          resumed.push(context.checkpoint?.page);
        },
      }),
      never: task({
        input: z.object({ collection: z.string() }),
        run: () => {},
      }),
      mine: task({
        owned: true,
        input: z.object({ cursor: z.string() }),
        run: () => {},
      }),
      defer: task({ run: (_input, context) => context.defer({ reason: "x" }) }),
      fail: task({ run: () => {} }),
      badOutput: task({
        output: z.object({ a: z.number() }),
        run: () => ({ a: 1 }),
      }),
    },
  });

  return { jobs, resumed, runtime };
};

const listed = async (jobs: ReturnType<typeof open>["jobs"]) => {
  const page = await jobs.query({ limit: 50, order: "oldest" }).read();

  if (page.status !== "ready") {
    throw new Error("The page did not load.");
  }

  return page.value.items;
};

test("a protocol 1 database written by the first release lists every job in every state", async () =>
  database(async (path) => {
    const { jobs } = open(path);

    try {
      const items = await listed(jobs);

      const count = (state: string) =>
        items.filter((item) => item.state === state).length;

      expect(items).toHaveLength(12);

      expect({
        queued: count("queued"),
        blocked: count("blocked"),
        running: count("running"),
        succeeded: count("succeeded"),
        failed: count("failed"),
        cancelled: count("cancelled"),
        expired: count("expired"),
        quarantined: count("quarantined"),
      }).toEqual({
        queued: 1,
        blocked: 1,
        running: 1,
        succeeded: 5,
        failed: 1,
        cancelled: 1,
        expired: 1,
        quarantined: 1,
      });
      expect(items.filter((item) => item.payload === "pruned")).toHaveLength(1);
      expect(items.every((item) => item.payload !== "incompatible")).toBe(true);
      expect(jobs.diagnostics.get()).toEqual([]);
      expect(items.find((item) => item.state === "quarantined")).toMatchObject({
        error: { code: "INVALID_OUTPUT" },
      });
      expect(items.find((item) => item.owner !== null)?.owner).toEqual({
        key: ["account", "ada"],
        generation: "s1",
      });
    } finally {
      await jobs.dispose();
    }
  }));

test("a protocol 1 database recovers its running job from the saved checkpoint and keeps accepting work", async () =>
  database(async (path) => {
    const { jobs, resumed, runtime } = open(path);

    try {
      await jobs.run();
      await runtime.advance(2_000);
      await jobs.run();

      const fresh = accepted(
        await jobs.task("ok").enqueue({ collection: "after-upgrade" }),
      );

      await jobs.run();

      expect(resumed).toEqual([4]);
      expect(await fresh.read()).toMatchObject({
        value: { state: "succeeded", output: { pages: 3 } },
      });
      expect(
        (await listed(jobs)).filter((item) => item.state === "running"),
      ).toEqual([]);
    } finally {
      await jobs.dispose();
    }
  }));

test("a protocol 1 database still recovers its request ids and joins its deduplication slots", async () =>
  database(async (path) => {
    const { jobs } = open(path);

    const raw = await nodeSqlite.openDatabaseAsync(path, {
      useNewConnection: true,
    });

    try {
      const receipt = await raw.getFirstAsync(
        "SELECT job FROM shift_receipts WHERE request = ?",
        ["r-succeeded"],
      );

      const slot = await raw.getFirstAsync("SELECT job FROM shift_slots", []);

      const recovered = accepted(
        await jobs
          .task("ok")
          .enqueue({ collection: "a" }, { request: { id: "r-succeeded" } }),
      );

      const joined = accepted(
        await jobs
          .task("hold")
          .enqueue(
            { collection: "h" },
            { dedupe: { key: ["h"], mode: "join-active" } },
          ),
      );

      expect(recovered.id).toBe(receipt?.job);
      expect(joined.id).toBe(slot?.job);
      expect(await raw.getAllAsync("PRAGMA foreign_key_check", [])).toEqual([]);
      expect(await raw.getFirstAsync("PRAGMA integrity_check", [])).toEqual({
        integrity_check: "ok",
      });
    } finally {
      await raw.closeAsync();
      await jobs.dispose();
    }
  }));
