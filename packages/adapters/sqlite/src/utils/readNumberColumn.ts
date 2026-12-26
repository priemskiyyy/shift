import { ShiftError } from "@priemskiyyy/shift/adapter";

import type { SqliteRow } from "src/types/SqliteRow";

/** Reads one numeric column; any other value is a protocol violation. */
export const readNumberColumn = (row: SqliteRow, column: string): number => {
  const value = row[column];

  if (typeof value !== "number") {
    throw new ShiftError({
      code: "PROTOCOL",
      message: `SQLite column ${column} is not a number.`,
    });
  }

  return value;
};
