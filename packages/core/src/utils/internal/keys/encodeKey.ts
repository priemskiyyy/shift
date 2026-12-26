import { KEY_LIMIT } from "src/utils/constants/limits";
import { canonicalJson } from "src/utils/internal/json/canonicalJson";
import { captureJson } from "src/utils/internal/json/captureJson";
import { keyPartsSchema } from "src/utils/internal/schema/keyPartsSchema";
import { parseOption } from "src/utils/internal/schema/parseOption";
import { ShiftError } from "src/utils/ShiftError";

export const encodeKey = (
  parts: Array<string | number | boolean | null>,
): string => {
  // The types allow scalars only; a caller without them gets an answer here, not a failure when the key is read back.
  const scalars = parseOption(keyPartsSchema, parts, {
    code: "VALIDATION",
    message: "A key is a list of strings, numbers, booleans and null.",
  });

  const canonical = canonicalJson(captureJson(scalars, KEY_LIMIT));

  // Percent encoding is portable ASCII and keeps scalar types and tuple boundaries.
  const encoded = `v1:${encodeURIComponent(canonical)}`;

  if (encoded.length > KEY_LIMIT) {
    throw new ShiftError({
      code: "VALIDATION",
      message: `The encoded key is longer than ${KEY_LIMIT} characters.`,
    });
  }

  return encoded;
};
