import type { StorageFacts } from "@priemskiyyy/shift/adapter";
import { SerialQueue, ShiftError } from "@priemskiyyy/shift/adapter";

import type { SqliteDatabase } from "src/types/SqliteDatabase";
import type { SqliteOptions } from "src/types/SqliteOptions";
import { applyConnectionSettings } from "src/utils/applyConnectionSettings";
import { assertSchemaVersion } from "src/utils/assertSchemaVersion";
import { SCHEMA_OBJECTS, SCHEMA_STATEMENTS } from "src/utils/constants/schema";
import { BUSY_TIMEOUT } from "src/utils/constants/settings";
import { readTextColumn } from "src/utils/readTextColumn";

export class SqliteConnection {
  #options: SqliteOptions;

  #connection: SqliteDatabase | null = null;

  #commands = new SerialQueue();

  #closed = false;

  constructor(options: SqliteOptions) {
    this.#options = options;
  }

  open = (): Promise<StorageFacts> =>
    this.#commands.run(async () => {
      const { facts } = await this.#connect();

      return facts;
    });

  read = <Value>(operation: (connection: SqliteDatabase) => Promise<Value>) =>
    this.#commands.run(async () => {
      try {
        return await operation(await this.#acquire());
      } catch (error) {
        if (error instanceof ShiftError) {
          throw error;
        }

        throw new ShiftError({
          code: "QUEUE_IO",
          message: "SQLite could not complete the queue read.",
          cause: error instanceof Error ? error : undefined,
        });
      }
    });

  transaction = <Value>(
    operation: (connection: SqliteDatabase) => Promise<Value>,
  ) =>
    this.#commands.run(async () => {
      let connection: SqliteDatabase | null = null;
      let began = false;
      let committing = false;
      let rolledBack = false;

      try {
        connection = await this.#acquire();
        await this.#begin(connection);
        began = true;

        const result = await operation(connection);

        committing = true;
        await connection.execAsync("COMMIT");

        return result;
      } catch (error) {
        if (began && connection !== null) {
          try {
            await connection.execAsync("ROLLBACK");
            rolledBack = true;
          } catch {
            this.#connection = null;
            await connection.closeAsync().catch(() => {
              // The connection is given up, and nobody can use what its close says.
            });
          }
        }

        // A transaction that still rolls back never committed, so the failure is definite.
        if (committing && !rolledBack && connection !== null) {
          if (this.#connection !== null) {
            this.#connection = null;
            await connection.closeAsync().catch(() => {
              // The connection is given up, and nobody can use what its close says.
            });
          }

          throw new ShiftError({
            code: "SUBMISSION_UNKNOWN",
            message:
              "SQLite commit acknowledgement was lost; re-read the durable record.",
            cause: error instanceof Error ? error : undefined,
          });
        }

        if (error instanceof ShiftError) {
          throw error;
        }

        throw new ShiftError({
          code: "QUEUE_IO",
          message: "SQLite could not complete the queue command.",
          cause: error instanceof Error ? error : undefined,
        });
      }
    });

  close = () =>
    this.#commands.run(async () => {
      this.#closed = true;

      const connection = this.#connection;

      this.#connection = null;
      await connection?.closeAsync();
    });

  #begin = async (connection: SqliteDatabase) => {
    try {
      await connection.execAsync("BEGIN IMMEDIATE");
    } catch (error) {
      // It may have begun although its answer was lost, and would keep the write lock.
      await connection.execAsync("ROLLBACK").catch(() => {
        // There is nothing to roll back after an ordinary refusal.
      });

      throw error;
    }
  };

  #connect = async () => {
    if (this.#closed) {
      throw new ShiftError({
        code: "DISPOSED",
        message: "The owned SQLite connection is closed.",
      });
    }

    const connection = await this.#options.open();

    try {
      // SQLite itself waits this long for another connection before a command fails as busy.
      await connection.execAsync(`PRAGMA busy_timeout = ${BUSY_TIMEOUT}`);

      // Checked before the journal changes, and again under the write lock, where no other version can interleave.
      await assertSchemaVersion(connection);

      const facts = await applyConnectionSettings(connection);

      const present = await connection.getAllAsync(
        `SELECT name FROM sqlite_master WHERE name IN (${SCHEMA_OBJECTS.map(() => "?").join(",")})`,
        SCHEMA_OBJECTS,
      );

      const names = present.map((row) => readTextColumn(row, "name"));

      // A complete schema needs no transaction, so an open does not take the write lock.
      if (SCHEMA_OBJECTS.some((name) => !names.includes(name))) {
        await connection.execAsync("BEGIN IMMEDIATE");

        try {
          await assertSchemaVersion(connection);

          for (const statement of SCHEMA_STATEMENTS) {
            await connection.execAsync(statement);
          }

          await connection.execAsync("COMMIT");
        } catch (error) {
          await connection.execAsync("ROLLBACK").catch(() => {
            // SQLite may have rolled back by itself.
          });

          throw error;
        }
      }

      this.#connection = connection;

      return { connection, facts };
    } catch (error) {
      await connection.closeAsync().catch(() => {
        // The connection is given up, and nobody can use what its close says.
      });

      throw error;
    }
  };

  #acquire = async () => this.#connection ?? (await this.#connect()).connection;
}
