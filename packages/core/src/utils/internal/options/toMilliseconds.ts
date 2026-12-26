import type { Duration } from "src/types/Duration";
import { durationSchema } from "src/utils/internal/schema/durationSchema";
import { ShiftError } from "src/utils/ShiftError";

/**
 * Converts a duration to whole milliseconds, or throws `INVALID_CONFIGURATION`
 * when it cannot.
 *
 * @example
 * ```ts
 * toMilliseconds({ minutes: 15 }); // 900000
 * ```
 */
export const toMilliseconds = (
  duration: Duration,
  subject = "A duration",
): number => {
  const parsed = durationSchema.safeParse(duration);

  if (!parsed.success) {
    throw new ShiftError({
      code: "INVALID_CONFIGURATION",
      message: `${subject} must be a Duration of finite, nonnegative units that adds up to whole milliseconds.`,
    });
  }

  return parsed.data;
};
