import * as z from "zod";

import { IDENTITY_LIMIT } from "src/utils/constants/limits";

// SQLite stores text as UTF-8, which turns every lone surrogate into U+FFFD, so
// two identities differing only there would become one row. expo-sqlite on iOS
// cuts a text at its first NUL, so two that begin alike would become one too.
const isPortable = (value: string) => {
  if (value.includes("\0")) {
    return false;
  }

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
  .refine(isPortable);
