import * as z from "zod";

import { IDENTITY_LIMIT } from "src/utils/constants/limits";

// SQLite stores text as UTF-8, which turns every lone surrogate into U+FFFD, so
// two identities differing only there would become one row.
const isWellFormed = (value: string) => {
  try {
    encodeURIComponent(value);

    return true;
  } catch {
    return false;
  }
};

export const identitySchema = z
  .string()
  .min(1)
  .max(IDENTITY_LIMIT)
  .refine(isWellFormed);
