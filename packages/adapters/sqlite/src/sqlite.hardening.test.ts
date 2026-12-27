import { createSubmission } from "@priemskiyyy/shift/testing";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";

import type { NodeSqliteSdk } from "src/fakeNodeSqlite.fixture";
import type { SqliteDatabase } from "src/types/SqliteDatabase";
import {
  nodeSqlite,
  nodeSqliteQueue,
  walSqlite,
} from "src/fakeNodeSqlite.fixture";

const request = {
  namespace: "review",
  configuration: {
    concurrency: 2,
    capacity: 100,
    installation: null,
    requireBinding: false,
  },
};

const database = async (operation: (path: string) => Promise<void>) => {
  const directory = await mkdtemp(join(tmpdir(), "shift-review-"));

  try {
    await operation(join(directory, "queue.db"));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
};

const wrapConnections = (
  wrap: (connection: SqliteDatabase) => SqliteDatabase,
): NodeSqliteSdk => ({
  openDatabaseAsync: async (name, options) =>
    wrap(await nodeSqlite.openDatabaseAsync(name, options)),
});

test("a WAL database keeps full synchronous so a committed command survives power loss", async () =>
  database(async (path) => {
    const session = await nodeSqliteQueue({
      sdk: walSqlite,
      database: { name: path },
    }).open(request);

    try {
      expect(session.facts).toMatchObject({ journal: "wal", synchronous: 2 });
    } finally {
      await session.close();
    }
  }));

test("a vanished namespace record is a protocol violation on reads as well as commands", async () =>
  database(async (path) => {
    const session = await nodeSqliteQueue({
      sdk: nodeSqlite,
      database: { name: path },
    }).open(request);

    const connection = await nodeSqlite.openDatabaseAsync(path, {
      useNewConnection: true,
    });

    try {
      await connection.runAsync("DELETE FROM shift_namespaces", []);
      await expect(session.readRevision()).rejects.toMatchObject({
        code: "PROTOCOL",
      });
      await expect(
        session.submit(createSubmission("one")),
      ).rejects.toMatchObject({ code: "PROTOCOL" });
    } finally {
      await connection.closeAsync();
      await session.close();
    }
  }));

test("a refused open closes the connection it opened", async () =>
  database(async (path) => {
    let opened = 0;
    let closed = 0;

    const sdk = wrapConnections((connection) => {
      opened += 1;

      return {
        ...connection,
        closeAsync: async () => {
          closed += 1;
          await connection.closeAsync();
        },
      };
    });

    const queue = nodeSqliteQueue({ sdk, database: { name: path } });

    await (await queue.open(request)).close();
    opened = 0;
    closed = 0;
    await expect(
      queue.open({
        ...request,
        configuration: { ...request.configuration, requireBinding: true },
      }),
    ).rejects.toMatchObject({ code: "INVALID_CONFIGURATION" });
    expect({ opened, closed }).toEqual({ opened: 1, closed: 1 });
  }));

test("closing a session closes its connection once", async () =>
  database(async (path) => {
    let closed = 0;

    const sdk = wrapConnections((connection) => ({
      ...connection,
      closeAsync: async () => {
        closed += 1;
        await connection.closeAsync();
      },
    }));

    const session = await nodeSqliteQueue({
      sdk,
      database: { name: path },
    }).open(request);

    await session.close();
    await session.close();
    expect(closed).toBe(1);
  }));

test("changing limits on reopen keeps the stored installation binding", async () =>
  database(async (path) => {
    const queue = nodeSqliteQueue({
      sdk: nodeSqlite,
      database: { name: path },
    });

    const binding = { ...request.configuration, requireBinding: true };

    const first = await queue.open({ ...request, configuration: binding });

    await first.verifyInstallation("install-a");
    await first.close();

    const second = await queue.open({
      ...request,
      configuration: { ...binding, concurrency: 3, capacity: 7 },
    });

    try {
      expect((await second.readNamespace()).configuration).toEqual({
        concurrency: 3,
        capacity: 7,
        installation: "install-a",
        requireBinding: true,
      });
    } finally {
      await second.close();
    }
  }));

test("a connection that does not enable foreign keys is refused as UNAVAILABLE", async () =>
  database(async (path) => {
    const sdk = wrapConnections((connection) => ({
      ...connection,
      getFirstAsync: async (sql, parameters) => {
        if (sql === "PRAGMA foreign_keys") {
          return { foreign_keys: 0 };
        }

        return connection.getFirstAsync(sql, parameters);
      },
    }));

    await expect(
      nodeSqliteQueue({ sdk, database: { name: path } }).open(request),
    ).rejects.toMatchObject({
      code: "UNAVAILABLE",
    });
  }));

test("a connection that keeps another journal mode than requested is refused as UNAVAILABLE", async () =>
  database(async (path) => {
    let reads = 0;

    const sdk = wrapConnections((connection) => ({
      ...connection,
      getFirstAsync: async (sql, parameters) => {
        if (sql === "PRAGMA journal_mode") {
          reads += 1;

          if (reads > 1) {
            return { journal_mode: "memory" };
          }
        }

        return connection.getFirstAsync(sql, parameters);
      },
    }));

    await expect(
      nodeSqliteQueue({ sdk, database: { name: path } }).open(request),
    ).rejects.toMatchObject({
      code: "UNAVAILABLE",
    });
  }));

test("a command waits for a competing writer instead of failing at once", async () =>
  database(async (path) => {
    const session = await nodeSqliteQueue({
      sdk: nodeSqlite,
      database: { name: path },
    }).open(request);

    const writer = await nodeSqlite.openDatabaseAsync(path, {
      useNewConnection: true,
    });

    try {
      // In a rollback journal a COMMIT waits for every reader, and the waiting command reads for a moment at each try.
      await writer.execAsync("PRAGMA busy_timeout = 5000");
      await writer.execAsync("BEGIN IMMEDIATE");

      let settled = false;

      const submitted = session.submit(createSubmission("waiting")).then(
        () => {
          settled = true;
        },
        () => {
          settled = true;
        },
      );

      // SQLite's own busy handler sleeps in the connection's thread, so the command stays pending while the writer holds the lock.
      for (let turn = 0; turn < 50; turn += 1) {
        await new Promise((resolve) => setImmediate(resolve));
      }

      expect(settled).toBe(false);
      await writer.execAsync("COMMIT");
      await submitted;
      expect(await session.readJob("waiting")).toMatchObject({ id: "waiting" });
    } finally {
      await writer.closeAsync();
      await session.close();
    }
  }));

test("recovery keeps going past an unreadable running row", async () =>
  database(async (path) => {
    const session = await nodeSqliteQueue({
      sdk: nodeSqlite,
      database: { name: path },
    }).open(request);

    const connection = await nodeSqlite.openDatabaseAsync(path, {
      useNewConnection: true,
    });

    try {
      await session.submit(createSubmission("damaged"));
      await session.submit(createSubmission("healthy"));

      const job = await session.readJob("healthy");

      if (job === null) {
        throw new Error("Missing fixture.");
      }

      const claimed = await session.claim({
        job: { id: job.id, revision: job.revision },
        task: job.task,
        runner: { id: "gone" },
        execution: { id: "gone" },
        at: 1000,
        duration: 1000,
      });

      expect(claimed.status).toBe("applied");
      await connection.runAsync(
        "UPDATE shift_jobs SET record = ?, state = 'running', lease_expires = 0, lease_runner = 'gone', execution = 'gone' WHERE id = ?",
        ['{"protocol":99}', "damaged"],
      );
      await expect(session.recover({ at: 5000, limit: 10 })).resolves.toBe(1);
      expect(await session.readJob("healthy")).toMatchObject({
        lifecycle: { state: "queued" },
        counts: { interruption: 1 },
      });
    } finally {
      await connection.closeAsync();
      await session.close();
    }
  }));

test("a failed re-read after a lost acknowledgement still reports SUBMISSION_UNKNOWN", async () =>
  database(async (path) => {
    let loseAcknowledgement = false;
    let refuseOpen = false;

    const sdk: NodeSqliteSdk = {
      openDatabaseAsync: async (name, options) => {
        if (refuseOpen) {
          throw new Error("The replacement connection is unavailable.");
        }

        const connection = await nodeSqlite.openDatabaseAsync(name, options);

        return {
          ...connection,
          execAsync: async (sql) => {
            await connection.execAsync(sql);

            if (sql === "COMMIT" && loseAcknowledgement) {
              loseAcknowledgement = false;
              refuseOpen = true;
              throw new Error(
                "Injected acknowledgement loss after real commit.",
              );
            }
          },
        };
      },
    };

    const session = await nodeSqliteQueue({
      sdk,
      database: { name: path },
    }).open(request);

    try {
      loseAcknowledgement = true;
      await expect(
        session.submit(createSubmission("maybe")),
      ).rejects.toMatchObject({ code: "SUBMISSION_UNKNOWN" });
    } finally {
      await session.close();
    }
  }));
