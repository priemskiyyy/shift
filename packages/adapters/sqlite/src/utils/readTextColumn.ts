import { ShiftError } from "@priemskiyyy/shift/adapter";

import type { SqliteRow } from "src/types/SqliteRow";

/** Reads one text column; any other value is a protocol violation. */
export const readTextColumn = (row: SqliteRow, column: string): string => {
  const value = row[column];

  if (typeof value !== "string") {
    throw new ShiftError({
      code: "PROTOCOL",
      message: `SQLite column ${column} is not text.`,
    });
  }

  return value;
};
