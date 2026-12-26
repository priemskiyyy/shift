import type { z } from "zod";

import type { ShiftErrorCode } from "src/types/ShiftErrorCode";
import { describeIssues } from "src/utils/internal/schema/describeIssues";
import { ShiftError } from "src/utils/ShiftError";

/** Parses caller input at a trust boundary and reports failure as a ShiftError, never a raw ZodError. */
export const parseOption = <TSchema extends z.ZodType, TValue>(
  schema: TSchema,
  value: TValue,
  failure: {
    code: Extract<ShiftErrorCode, "INVALID_CONFIGURATION" | "VALIDATION">;
    message: string;
  },
): z.output<TSchema> => {
  const result = schema.safeParse(value);

  if (!result.success) {
    // "The options are not valid." becomes "The options are not valid at timing.delay (unknown secs)."
    const where = describeIssues(result.error.issues).join(", ");

    throw new ShiftError({
      code: failure.code,
      message:
        where === ""
          ? failure.message
          : `${failure.message.replace(/\.$/, "")} at ${where}.`,
      cause: result.error,
    });
  }

  return result.data;
};
