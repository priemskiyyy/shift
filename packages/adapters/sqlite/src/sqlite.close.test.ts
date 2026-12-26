import { Shift, task } from "@priemskiyyy/shift";
import { createMockRuntime } from "@priemskiyyy/shift/mock";
import { createSubmission } from "@priemskiyyy/shift/testing";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";

import { nodeSqlite, nodeSqliteQueue } from "src/fakeNodeSqlite.fixture";

test("disposal resolves even when the driver fails to close its connection", async () => {
  const directory = await mkdtemp(join(tmpdir(), "shift-close-"));

  const jobs = new Shift({
    namespace: "close",
    runtime: createMockRuntime(),
    queue: nodeSqliteQueue({
      sdk: {
        openDatabaseAsync: async (name, options) => {
          const connection = await nodeSqlite.openDatabaseAsync(name, options);

          return {
            ...connection,
            closeAsync: async () => {
              await connection.closeAsync();

              throw new Error("unable to close due to unfinalized statements");
            },
          };
        },
      },
      database: { name: join(directory, "queue.db") },
    }),
    tasks: { work: task({ run: () => {} }) },
  });

  try {
    await jobs.ready();
    await expect(jobs.dispose()).resolves.toBeUndefined();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("an open refused before the schema exists, such as for a future protocol, closes the connection it opened", async () => {
  const directory = await mkdtemp(join(tmpdir(), "shift-close-"));
  const path = join(directory, "queue.db");
  let closed = 0;

  const raw = await nodeSqlite.openDatabaseAsync(path, {
    useNewConnection: true,
  });

  try {
    await raw.execAsync(
      "CREATE TABLE shift_schema(singleton INTEGER PRIMARY KEY, version INTEGER); INSERT INTO shift_schema VALUES(1,99)",
    );

    const queue = nodeSqliteQueue({
      sdk: {
        openDatabaseAsync: async (name, options) => {
          const connection = await nodeSqlite.openDatabaseAsync(name, options);

          return {
            ...connection,
            closeAsync: async () => {
              closed += 1;
              await connection.closeAsync();
            },
          };
        },
      },
      database: { name: path },
    });

    await expect(
      queue.open({
        namespace: "close",
        configuration: {
          concurrency: 1,
          capacity: 10,
          installation: null,
          requireBinding: false,
        },
      }),
    ).rejects.toMatchObject({ code: "UNSUPPORTED_VERSION" });
    expect(closed).toBe(1);
  } finally {
    await raw.closeAsync();
    await rm(directory, { recursive: true, force: true });
  }
});

test("a driver that returns a non-text record is a protocol violation, not a crash", async () => {
  const directory = await mkdtemp(join(tmpdir(), "shift-close-"));
  let corrupt = false;

  const queue = nodeSqliteQueue({
    sdk: {
      openDatabaseAsync: async (name, options) => {
        const connection = await nodeSqlite.openDatabaseAsync(name, options);

        return {
          ...connection,
          getFirstAsync: async (sql, parameters) => {
            const row = await connection.getFirstAsync(sql, parameters);

            if (corrupt && row !== null && "record" in row) {
              return { ...row, record: 42 };
            }

            return row;
          },
        };
      },
    },
    database: { name: join(directory, "queue.db") },
  });

  const session = await queue.open({
    namespace: "close",
    configuration: {
      concurrency: 1,
      capacity: 10,
      installation: null,
      requireBinding: false,
    },
  });

  try {
    await session.submit(createSubmission("one"));
    corrupt = true;
    await expect(session.readJob("one")).rejects.toMatchObject({
      code: "PROTOCOL",
    });
  } finally {
    corrupt = false;
    await session.close();
    await rm(directory, { recursive: true, force: true });
  }
});
