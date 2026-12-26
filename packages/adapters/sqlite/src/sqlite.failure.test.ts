import { Shift, task } from "@priemskiyyy/shift";
import { createMockRuntime, accepted } from "@priemskiyyy/shift/mock";
import { createSubmission } from "@priemskiyyy/shift/testing";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";

import type { NodeSqliteSdk } from "src/fakeNodeSqlite.fixture";
import type { SqliteDatabase } from "src/types/SqliteDatabase";
import {
  deleteSqlite,
  nodeSqlite,
  nodeSqliteQueue,
  walSqlite,
} from "src/fakeNodeSqlite.fixture";

const request = {
  namespace: "sqlite-failure",
  configuration: {
    concurrency: 1,
    capacity: 100,
    installation: null,
    requireBinding: false,
  },
};

const database = async (operation: (path: string) => Promise<void>) => {
  const directory = await mkdtemp(join(tmpdir(), "shift-failure-"));

  try {
    await operation(join(directory, "queue.db"));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
};

test("a committed submission survives a lost COMMIT acknowledgement and connection replacement", async () =>
  database(async (path) => {
    let loseAcknowledgement = false;

    const sdk: NodeSqliteSdk = {
      openDatabaseAsync: async (name, options) => {
        const connection = await nodeSqlite.openDatabaseAsync(name, options);

        return {
          ...connection,
          execAsync: async (sql) => {
            await connection.execAsync(sql);

            if (sql === "COMMIT" && loseAcknowledgement) {
              loseAcknowledgement = false;

              throw new Error(
                "Injected acknowledgement loss after real commit.",
              );
            }
          },
        };
      },
    };

    const jobs = new Shift({
      namespace: "acknowledgement",
      queue: nodeSqliteQueue({ sdk, database: { name: path } }),
      runtime: createMockRuntime(),
      tasks: { work: task({ version: 1, run: () => {} }) },
    });

    try {
      await jobs.ready();
      loseAcknowledgement = true;

      const queued = accepted(
        await jobs.task("work").enqueue({ request: { id: "recovered" } }),
      );

      expect(
        await jobs.task("work").enqueue({ request: { id: "recovered" } }),
      ).toMatchObject({ status: "accepted", job: { id: queued.id } });
      expect((await jobs.run()).succeeded).toBe(1);
      expect(await queued.read()).toMatchObject({
        value: { state: "succeeded" },
      });
    } finally {
      await jobs.dispose();
    }
  }));

test("corrupt or future wire records do not prevent later healthy execution and are preserved", async () =>
  database(async (path) => {
    const jobs = new Shift({
      namespace: "corruption",
      queue: nodeSqliteQueue({ sdk: nodeSqlite, database: { name: path } }),
      runtime: createMockRuntime(),
      tasks: { work: task({ version: 1, run: () => {} }) },
    });

    const connection = await nodeSqlite.openDatabaseAsync(path, {
      useNewConnection: true,
    });

    try {
      const broken = accepted(await jobs.task("work").enqueue());
      const healthy = accepted(await jobs.task("work").enqueue());

      await connection.runAsync(
        "UPDATE shift_jobs SET record = ? WHERE id = ?",
        ['{"protocol":99}', broken.id],
      );
      expect((await jobs.run()).succeeded).toBe(1);
      expect(await healthy.read()).toMatchObject({
        value: { state: "succeeded" },
      });
      expect(
        await connection.getFirstAsync(
          "SELECT record FROM shift_jobs WHERE id = ?",
          [broken.id],
        ),
      ).toEqual({ record: '{"protocol":99}' });
      expect(jobs.diagnostics.get()).toContainEqual(
        expect.objectContaining({ code: "UNREADABLE_QUEUE_ROW" }),
      );
    } finally {
      await connection.closeAsync();
      await jobs.dispose();
    }
  }));

test("future queue protocol refuses opening before journal mutation", async () =>
  database(async (path) => {
    const connection = await nodeSqlite.openDatabaseAsync(path, {
      useNewConnection: true,
    });

    try {
      await connection.execAsync(
        "CREATE TABLE shift_schema(singleton INTEGER PRIMARY KEY, version INTEGER); INSERT INTO shift_schema VALUES(1,99)",
      );

      const queue = nodeSqliteQueue({
        sdk: nodeSqlite,
        database: { name: path },
      });

      await expect(queue.open(request)).rejects.toMatchObject({
        code: "UNSUPPORTED_VERSION",
      });
      expect(await connection.getFirstAsync("PRAGMA journal_mode", [])).toEqual(
        { journal_mode: "delete" },
      );
    } finally {
      await connection.closeAsync();
    }
  }));

const killedInsideTransaction = (
  sdk: NodeSqliteSdk,
  journal: "wal" | "delete",
) =>
  database(async (path) => {
    const queue = nodeSqliteQueue({ sdk, database: { name: path } });
    const session = await queue.open(request);

    expect(session.facts.journal).toBe(journal);

    await session.submit(createSubmission("survivor"));
    await session.close();

    const child = spawn(
      process.execPath,
      [
        "--input-type=commonjs",
        "-e",
        `
    const { DatabaseSync } = require("node:sqlite");
    const database = new DatabaseSync(process.argv[1]);
    database.exec("BEGIN IMMEDIATE");
    database.prepare("UPDATE shift_jobs SET record = ? WHERE id = ?").run('{"partial":true}', 'survivor');
    process.send("transaction-written");
    setInterval(() => {}, 1000);
  `,
        path,
      ],
      { stdio: ["ignore", "ignore", "pipe", "ipc"] },
    );

    try {
      await once(child, "message");
      child.kill("SIGKILL");
      await once(child, "exit");

      const reopened = await queue.open(request);

      try {
        expect(await reopened.readJob("survivor")).toMatchObject({
          id: "survivor",
          lifecycle: { state: "queued" },
          revision: 1,
        });
      } finally {
        await reopened.close();
      }
    } finally {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill("SIGKILL");
      }
    }
  });

test("a process killed inside a WAL write transaction leaves no partial durable mutation", () =>
  killedInsideTransaction(walSqlite, "wal"));

test("a process killed inside a DELETE-journal write transaction leaves no partial durable mutation", () =>
  killedInsideTransaction(deleteSqlite, "delete"));

test("failed job insertion rolls back the job, receipt and namespace sequence together", async () =>
  database(async (path) => {
    let failReceipt = false;

    const sdk: NodeSqliteSdk = {
      openDatabaseAsync: async (name, options) => {
        const connection = await nodeSqlite.openDatabaseAsync(name, options);

        return {
          ...connection,
          runAsync: async (sql, parameters) => {
            if (sql.startsWith("INSERT INTO shift_receipts") && failReceipt) {
              failReceipt = false;

              throw new Error("Injected disk write failure.");
            }

            return connection.runAsync(sql, parameters);
          },
        };
      },
    };

    const queue = nodeSqliteQueue({ sdk, database: { name: path } });
    const session = await queue.open(request);

    try {
      failReceipt = true;
      await expect(
        session.submit(createSubmission("rollback")),
      ).rejects.toMatchObject({ code: "QUEUE_IO" });
      expect(await session.readJob("rollback")).toBeNull();
      expect(await session.readSubmission("work", "rollback")).toBeNull();
      expect((await session.readNamespace()).sequence).toBe(0);
      await session.submit(createSubmission("retry"));
      expect((await session.readJob("retry"))?.sequence).toBe(1);
    } finally {
      await session.close();
    }
  }));

test("a SQLite without the reset fix runs in DELETE mode with full synchronous", async () =>
  database(async (path) => {
    const session = await nodeSqliteQueue({
      sdk: deleteSqlite,
      database: { name: path },
    }).open(request);

    try {
      expect(session.facts).toMatchObject({
        journal: "delete",
        synchronous: 3,
      });
    } finally {
      await session.close();
    }
  }));

test("the busy timeout is installed before the connection touches the database", async () =>
  database(async (path) => {
    const statements: string[] = [];

    const sdk: NodeSqliteSdk = {
      openDatabaseAsync: async (name, options) => {
        const connection = await nodeSqlite.openDatabaseAsync(name, options);

        return {
          ...connection,
          execAsync: (sql) => {
            statements.push(sql);

            return connection.execAsync(sql);
          },
          getFirstAsync: (sql, parameters) => {
            statements.push(sql);

            return connection.getFirstAsync(sql, parameters);
          },
        };
      },
    };

    const session = await nodeSqliteQueue({
      sdk,
      database: { name: path },
    }).open(request);

    try {
      expect(statements[0]).toMatch(/^PRAGMA busy_timeout = \d+$/);
    } finally {
      await session.close();
    }
  }));

const wrapConnections = (
  wrap: (connection: SqliteDatabase) => SqliteDatabase,
): NodeSqliteSdk => ({
  openDatabaseAsync: async (name, options) =>
    wrap(await nodeSqlite.openDatabaseAsync(name, options)),
});

test("a replacement connection keeps the limits another session stored meanwhile", async () =>
  database(async (path) => {
    let loseAcknowledgement = false;

    const sdk = wrapConnections((connection) => ({
      ...connection,
      execAsync: async (sql) => {
        await connection.execAsync(sql);

        if (sql === "COMMIT" && loseAcknowledgement) {
          loseAcknowledgement = false;

          throw new Error("Injected acknowledgement loss after real commit.");
        }
      },
    }));

    const first = await nodeSqliteQueue({
      sdk,
      database: { name: path },
    }).open({
      ...request,
      configuration: {
        ...request.configuration,
        concurrency: 1,
        capacity: 100,
      },
    });

    const second = await nodeSqliteQueue({
      sdk: nodeSqlite,
      database: { name: path },
    }).open({
      ...request,
      configuration: {
        ...request.configuration,
        concurrency: 4,
        capacity: 200,
      },
    });

    try {
      loseAcknowledgement = true;
      await expect(
        first.submit(createSubmission("lost")),
      ).rejects.toMatchObject({ code: "SUBMISSION_UNKNOWN" });

      // The next command reconnects, and it must not write its own limits back.
      expect((await first.readNamespace()).configuration).toMatchObject({
        concurrency: 4,
        capacity: 200,
      });
    } finally {
      await first.close();
      await second.close();
    }
  }));

test("reopening a namespace updates its limits and refuses a different binding requirement", async () =>
  database(async (path) => {
    const queue = nodeSqliteQueue({
      sdk: nodeSqlite,
      database: { name: path },
    });

    await (await queue.open(request)).close();

    const reopened = await queue.open({
      ...request,
      configuration: { ...request.configuration, concurrency: 5, capacity: 7 },
    });

    try {
      expect((await reopened.readNamespace()).configuration).toMatchObject({
        concurrency: 5,
        capacity: 7,
      });
    } finally {
      await reopened.close();
    }

    await expect(
      queue.open({
        ...request,
        configuration: { ...request.configuration, requireBinding: true },
      }),
    ).rejects.toMatchObject({ code: "INVALID_CONFIGURATION" });
  }));

test("a damaged job row never shortens a page, so a short page means the last page", async () =>
  database(async (path) => {
    const session = await nodeSqliteQueue({
      sdk: nodeSqlite,
      database: { name: path },
    }).open(request);

    const connection = await nodeSqlite.openDatabaseAsync(path, {
      useNewConnection: true,
    });

    try {
      for (const id of ["a", "b", "c", "d"]) {
        await session.submit(createSubmission(id));
      }

      await connection.runAsync(
        "UPDATE shift_jobs SET record = ? WHERE id = ?",
        ["{", "d"],
      );

      const first = await session.queryJobs({ limit: 2, order: "newest" });

      expect(first.map((job) => job.id)).toEqual(["c", "b"]);

      const second = await session.queryJobs({
        limit: 2,
        order: "newest",
        after: first[1]?.sequence,
      });

      expect(second.map((job) => job.id)).toEqual(["a"]);

      await connection.runAsync(
        "UPDATE shift_jobs SET record = ? WHERE id IN ('a','b','c')",
        ["{"],
      );
      expect(await session.queryJobs({ limit: 2, order: "oldest" })).toEqual(
        [],
      );
    } finally {
      await connection.closeAsync();
      await session.close();
    }
  }));

test("a job whose stored record is large after JSON escaping is still claimable", async () =>
  database(async (path) => {
    const session = await nodeSqliteQueue({
      sdk: nodeSqlite,
      database: { name: path },
    }).open(request);

    const connection = await nodeSqlite.openDatabaseAsync(path, {
      useNewConnection: true,
    });

    try {
      await session.submit(
        createSubmission("big", {
          input: { kind: "json", value: "\u0001".repeat(50_000) },
        }),
      );

      const stored = await connection.getFirstAsync(
        "SELECT length(record) AS length FROM shift_jobs WHERE id = 'big'",
        [],
      );

      expect(stored?.length ?? 0).toBeGreaterThan(262_144);

      const page = await session.queryCandidates({ at: 5000, limit: 10 });

      expect(page.unreadable).toBe(0);
      expect(page.jobs.map((job) => job.id)).toEqual(["big"]);
    } finally {
      await connection.closeAsync();
      await session.close();
    }
  }));

test("a busy database fails the command once as QUEUE_IO and keeps the driver error as its cause", async () =>
  database(async (path) => {
    let lockedReads = 0;
    let lockedBegins = 0;
    let begins = 0;

    const sdk = wrapConnections((connection) => ({
      ...connection,
      getFirstAsync: async (sql, parameters) => {
        if (
          sql.startsWith("SELECT record FROM shift_namespaces") &&
          lockedReads > 0
        ) {
          lockedReads -= 1;

          throw new Error("database is locked");
        }

        return connection.getFirstAsync(sql, parameters);
      },
      execAsync: async (sql) => {
        if (sql === "BEGIN IMMEDIATE" && lockedBegins > 0) {
          lockedBegins -= 1;
          begins += 1;

          throw new Error("SQLITE_BUSY: database is locked");
        }

        await connection.execAsync(sql);
      },
    }));

    const session = await nodeSqliteQueue({
      sdk,
      database: { name: path },
    }).open(request);

    try {
      lockedReads = 1;
      await expect(session.readRevision()).rejects.toMatchObject({
        code: "QUEUE_IO",
        cause: { message: "database is locked" },
      });

      lockedBegins = 5;
      await expect(
        session.submit(createSubmission("busy")),
      ).rejects.toMatchObject({
        code: "QUEUE_IO",
        cause: { message: "SQLITE_BUSY: database is locked" },
      });
      expect(begins).toBe(1);

      lockedBegins = 0;
      expect(await session.readJob("busy")).toBeNull();
    } finally {
      await session.close();
    }
  }));

test("a COMMIT that fails and rolls back is a definite failure, not an unknown submission", async () =>
  database(async (path) => {
    let failCommit = false;

    const sdk = wrapConnections((connection) => ({
      ...connection,
      execAsync: async (sql) => {
        if (sql === "COMMIT" && failCommit) {
          failCommit = false;

          throw new Error("disk I/O error");
        }

        await connection.execAsync(sql);
      },
    }));

    const session = await nodeSqliteQueue({
      sdk,
      database: { name: path },
    }).open(request);

    try {
      failCommit = true;
      await expect(
        session.submit(createSubmission("refused")),
      ).rejects.toMatchObject({ code: "QUEUE_IO" });
      expect(await session.readJob("refused")).toBeNull();
      await session.submit(createSubmission("next"));
      expect(await session.readJob("next")).toMatchObject({ id: "next" });
    } finally {
      await session.close();
    }
  }));

test("a failed ROLLBACK replaces the connection and the next command still succeeds", async () =>
  database(async (path) => {
    let failReceipt = false;
    let failRollback = false;
    let opened = 0;

    const sdk: NodeSqliteSdk = {
      openDatabaseAsync: async (name, options) => {
        const connection = await nodeSqlite.openDatabaseAsync(name, options);

        opened += 1;

        return {
          ...connection,
          runAsync: async (sql, parameters) => {
            if (sql.startsWith("INSERT INTO shift_receipts") && failReceipt) {
              failReceipt = false;

              throw new Error("Injected disk write failure.");
            }

            return connection.runAsync(sql, parameters);
          },
          execAsync: async (sql) => {
            if (sql === "ROLLBACK" && failRollback) {
              failRollback = false;

              throw new Error("Injected rollback failure.");
            }

            await connection.execAsync(sql);
          },
        };
      },
    };

    const session = await nodeSqliteQueue({
      sdk,
      database: { name: path },
    }).open(request);

    try {
      failReceipt = true;
      failRollback = true;
      await expect(
        session.submit(createSubmission("broken")),
      ).rejects.toMatchObject({ code: "QUEUE_IO" });
      expect(opened).toBe(1);

      await session.submit(createSubmission("recovered"));
      expect(opened).toBe(2);
      expect(await session.readJob("broken")).toBeNull();
      expect(await session.readJob("recovered")).toMatchObject({
        id: "recovered",
      });
    } finally {
      await session.close();
    }
  }));

test("a lost acknowledgement still tells local observers the revision the database holds", async () =>
  database(async (path) => {
    let loseAcknowledgement = false;

    const sdk = wrapConnections((connection) => ({
      ...connection,
      execAsync: async (sql) => {
        await connection.execAsync(sql);

        if (sql === "COMMIT" && loseAcknowledgement) {
          loseAcknowledgement = false;

          throw new Error("Injected acknowledgement loss after real commit.");
        }
      },
    }));

    const session = await nodeSqliteQueue({
      sdk,
      database: { name: path },
    }).open(request);

    let notifications = 0;

    const unsubscribe = session.observe(() => {
      notifications += 1;
    });

    try {
      loseAcknowledgement = true;
      await expect(
        session.submit(createSubmission("maybe")),
      ).rejects.toMatchObject({ code: "SUBMISSION_UNKNOWN" });
      expect(notifications).toBe(1);
    } finally {
      unsubscribe();
      await session.close();
    }
  }));

test("a damaged namespace record is reported as a protocol violation", async () =>
  database(async (path) => {
    const queue = nodeSqliteQueue({
      sdk: nodeSqlite,
      database: { name: path },
    });

    await (await queue.open(request)).close();

    const connection = await nodeSqlite.openDatabaseAsync(path, {
      useNewConnection: true,
    });

    try {
      await connection.runAsync("UPDATE shift_namespaces SET record = ?", [
        "{",
      ]);
      await expect(queue.open(request)).rejects.toMatchObject({
        code: "PROTOCOL",
      });
    } finally {
      await connection.closeAsync();
    }
  }));

test("an existing WAL file is never reopened on a SQLite without the reset fix", async () =>
  database(async (path) => {
    await (
      await nodeSqliteQueue({
        sdk: walSqlite,
        database: { name: path },
      }).open(request)
    ).close();

    await expect(
      nodeSqliteQueue({
        sdk: deleteSqlite,
        database: { name: path },
      }).open(request),
    ).rejects.toMatchObject({ code: "UNSUPPORTED_VERSION" });
  }));

test("asserting authority takes no write lock", async () =>
  database(async (path) => {
    let begins = 0;

    const sdk = wrapConnections((connection) => ({
      ...connection,
      execAsync: async (sql) => {
        if (sql === "BEGIN IMMEDIATE") {
          begins += 1;
        }

        await connection.execAsync(sql);
      },
    }));

    const session = await nodeSqliteQueue({
      sdk,
      database: { name: path },
    }).open(request);

    try {
      await session.submit(createSubmission("job"));

      const job = await session.readJob("job");

      if (job === null) {
        throw new Error("Fixture disappeared.");
      }

      const claim = await session.claim({
        job,
        task: job.task,
        at: 1000,
        duration: 60_000,
        runner: { id: "runner" },
        execution: { id: "execution" },
      });

      if (
        claim.status !== "applied" ||
        claim.job.lifecycle.state !== "running"
      ) {
        throw new Error("Claim failed.");
      }

      begins = 0;
      await session.assertCurrent({
        lease: claim.job.lifecycle.lease,
        at: 1001,
      });
      expect(begins).toBe(0);
    } finally {
      await session.close();
    }
  }));

test("several connections opening a fresh database at once all succeed", async () => {
  for (let round = 0; round < 6; round += 1) {
    await database(async (path) => {
      const sessions = await Promise.all(
        [1, 2, 3, 4].map(() =>
          nodeSqliteQueue({ sdk: walSqlite, database: { name: path } }).open(
            request,
          ),
        ),
      );

      expect(sessions.map((session) => session.facts.journal)).toEqual([
        "wal",
        "wal",
        "wal",
        "wal",
      ]);
      await Promise.all(sessions.map((session) => session.close()));
    });
  }
});
