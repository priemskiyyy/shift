import type { Migration } from "src/types/Migration";
import { ShiftError } from "src/utils/ShiftError";

export const assertMigrations = (
  migrations: Record<number, Migration> | undefined,
  version: number,
) => {
  for (const from of Object.keys(migrations ?? {})) {
    const number = Number.parseInt(from, 10);

    if (
      !Number.isSafeInteger(number) ||
      number.toString() !== from ||
      number < 1 ||
      number >= version
    ) {
      throw new ShiftError({
        code: "INVALID_CONFIGURATION",
        message:
          "A migration is keyed by the older version it upgrades, from 1 up to the version before this one.",
      });
    }
  }
};
