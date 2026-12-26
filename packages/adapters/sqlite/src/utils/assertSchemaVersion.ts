import { ShiftError } from "@priemskiyyy/shift/adapter";

import type { SqliteDatabase } from "src/types/SqliteDatabase";
import { SCHEMA_VERSION } from "src/utils/constants/schema";
import { readNumberColumn } from "src/utils/readNumberColumn";

/** Refuses a database stamped with any other protocol than the one this engine speaks. */
export const assertSchemaVersion = async (connection: SqliteDatabase) => {
  const schema = await connection.getFirstAsync(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'shift_schema'",
    [],
  );

  if (schema === null) {
    return;
  }

  const row = await connection.getFirstAsync(
    "SELECT version FROM shift_schema WHERE singleton = 1",
    [],
  );

  const stored = row === null ? null : readNumberColumn(row, "version");

  if (stored === SCHEMA_VERSION) {
    return;
  }

  throw new ShiftError({
    code: "UNSUPPORTED_VERSION",
    message: `The database uses Shift queue protocol ${stored ?? "none"}, and this engine speaks protocol ${SCHEMA_VERSION}.`,
  });
};
