import type { StorageFacts } from "@priemskiyyy/shift/adapter";
import { ShiftError } from "@priemskiyyy/shift/adapter";

import type { SqliteDatabase } from "src/types/SqliteDatabase";
import {
  JOURNAL_ATTEMPTS,
  SYNCHRONOUS_EXTRA,
  SYNCHRONOUS_FULL,
} from "src/utils/constants/settings";
import { isWalSafe } from "src/utils/isWalSafe";
import { readNumberColumn } from "src/utils/readNumberColumn";
import { readTextColumn } from "src/utils/readTextColumn";

/**
 * Switching the journal needs exclusive access. SQLite's busy timeout waits for
 * an open reader, but not for a connection that is itself switching, so when
 * several connections open a fresh file at once one switches it and the others
 * fail. A failure is fine once the file already has the journal.
 */
const switchJournal = async (
  connection: SqliteDatabase,
  journal: "wal" | "delete",
) => {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await connection.execAsync(`PRAGMA journal_mode = ${journal}`);

      return;
    } catch (error) {
      const current = await connection.getFirstAsync("PRAGMA journal_mode", []);

      if (
        current !== null &&
        readTextColumn(current, "journal_mode").toLowerCase() === journal
      ) {
        return;
      }

      if (attempt >= JOURNAL_ATTEMPTS) {
        throw error;
      }
    }
  }
};

/** WAL only on a SQLite with the reset fix, DELETE otherwise; the result is read back, never assumed. */
export const applyConnectionSettings = async (
  connection: SqliteDatabase,
): Promise<StorageFacts> => {
  const engineRow = await connection.getFirstAsync(
    "SELECT sqlite_version() AS version, sqlite_source_id() AS source",
    [],
  );

  const currentRow = await connection.getFirstAsync("PRAGMA journal_mode", []);

  if (engineRow === null || currentRow === null) {
    throw new ShiftError({
      code: "UNAVAILABLE",
      message: "SQLite did not report its engine or journal mode.",
    });
  }

  const version = readTextColumn(engineRow, "version");
  const source = readTextColumn(engineRow, "source");

  const currentJournal = readTextColumn(
    currentRow,
    "journal_mode",
  ).toLowerCase();

  const safe = isWalSafe(version);

  if (currentJournal === "wal" && !safe) {
    throw new ShiftError({
      code: "UNSUPPORTED_VERSION",
      message:
        "This existing WAL database requires a SQLite build containing the WAL reset fix.",
    });
  }

  const journal = safe ? "wal" : "delete";

  const synchronous =
    journal === "delete" ? SYNCHRONOUS_EXTRA : SYNCHRONOUS_FULL;

  if (currentJournal !== journal) {
    await switchJournal(connection, journal);
  }

  for (const pragma of [
    `PRAGMA synchronous = ${synchronous}`,
    "PRAGMA foreign_keys = ON",
  ]) {
    await connection.execAsync(pragma);
  }

  const actualJournal = await connection.getFirstAsync(
    "PRAGMA journal_mode",
    [],
  );

  const actualSync = await connection.getFirstAsync("PRAGMA synchronous", []);
  const foreignKeys = await connection.getFirstAsync("PRAGMA foreign_keys", []);

  if (
    actualJournal === null ||
    actualSync === null ||
    foreignKeys === null ||
    readTextColumn(actualJournal, "journal_mode").toLowerCase() !== journal ||
    readNumberColumn(actualSync, "synchronous") !== synchronous ||
    readNumberColumn(foreignKeys, "foreign_keys") !== 1
  ) {
    throw new ShiftError({
      code: "UNAVAILABLE",
      message: "SQLite did not apply the requested durability settings.",
    });
  }

  return { version, source, journal, synchronous };
};
