import { Worker } from "node:worker_threads";

import type { SqliteDatabase } from "src/types/SqliteDatabase";
import type { SqliteRow } from "src/types/SqliteRow";
import type { SqliteValue } from "src/types/SqliteValue";

const workerCode = `
const { parentPort, workerData } = require("node:worker_threads");
const { DatabaseSync } = require("node:sqlite");
const database = new DatabaseSync(workerData);
parentPort.on("message", ({ id, operation, sql, parameters }) => {
  try {
    let value = null;
    if (operation === "exec") database.exec(sql);
    if (operation === "run") value = { changes: Number(database.prepare(sql).run(...parameters).changes) };
    if (operation === "first") value = database.prepare(sql).get(...parameters) ?? null;
    if (operation === "all") value = database.prepare(sql).all(...parameters);
    if (operation === "close") database.close();
    parentPort.postMessage({ id, status: "ok", value: JSON.stringify(value) });
  } catch (error) {
    parentPort.postMessage({ id, status: "error", message: error.message });
  }
});
`;

/**
 * Opens a dedicated connection on a real node:sqlite database inside a worker
 * thread, so concurrent connections behave like separate native connections.
 * For adapter conformance tests only.
 *
 * @example
 * ```ts
 * const database = await openNodeSqlite("/tmp/queue.db");
 * ```
 */
export const openNodeSqlite = async (name: string): Promise<SqliteDatabase> => {
  const worker = new Worker(workerCode, { eval: true, workerData: name });

  const pending = new Map<
    number,
    { resolve: (value: string) => void; reject: (error: Error) => void }
  >();

  let sequence = 0;

  worker.on(
    "message",
    (
      message:
        | { id: number; status: "ok"; value: string }
        | { id: number; status: "error"; message: string },
    ) => {
      const operation = pending.get(message.id);

      pending.delete(message.id);

      if (operation === undefined) {
        return;
      }

      if (message.status === "error") {
        operation.reject(new Error(message.message));

        return;
      }

      operation.resolve(message.value);
    },
  );

  worker.on("error", (error: Error) => {
    for (const operation of pending.values()) {
      operation.reject(error);
    }

    pending.clear();
  });

  const send = (
    operation: string,
    sql = "",
    parameters: SqliteValue[] = [],
  ): Promise<string> => {
    sequence += 1;

    const id = sequence;

    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      worker.postMessage({ id, operation, sql, parameters });
    });
  };

  return {
    execAsync: async (sql) => {
      await send("exec", sql);
    },
    runAsync: async (sql, parameters): Promise<{ changes: number }> =>
      JSON.parse(await send("run", sql, parameters)),
    getFirstAsync: async (sql, parameters = []): Promise<SqliteRow | null> =>
      JSON.parse(await send("first", sql, parameters)),
    getAllAsync: async (sql, parameters = []): Promise<SqliteRow[]> =>
      JSON.parse(await send("all", sql, parameters)),
    closeAsync: async () => {
      await send("close");
      await worker.terminate();
    },
  };
};
