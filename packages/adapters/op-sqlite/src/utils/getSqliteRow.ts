import type { SqliteRow } from "@priemskiyyy/shift-sqlite";
import { ShiftError } from "@priemskiyyy/shift/adapter";

import type { OpSqliteScalar } from "src/types/OpSqliteScalar";

/** Narrows an op-sqlite row to the text, number and null values Shift stores; anything else is a protocol violation. */
export const getSqliteRow = (
  row: Record<string, OpSqliteScalar>,
): SqliteRow => {
  const result: SqliteRow = {};

  for (const [column, value] of Object.entries(row)) {
    if (
      typeof value === "string" ||
      typeof value === "number" ||
      value === null
    ) {
      result[column] = value;

      continue;
    }

    throw new ShiftError({
      code: "PROTOCOL",
      message: `op-sqlite returned an unsupported value for column ${column}.`,
    });
  }

  return result;
};
