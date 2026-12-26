import type { SqliteValue } from "src/types/SqliteValue";

/** One result row, keyed by column name. */
export type SqliteRow = { [column: string]: SqliteValue };
