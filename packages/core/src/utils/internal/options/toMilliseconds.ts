import { is, ms } from "@priemskiyyy/noon";
import type { Duration } from "@priemskiyyy/noon";

import { ShiftError } from "src/utils/ShiftError";

/**
 * Converts a duration to whole milliseconds, or throws `INVALID_CONFIGURATION`
 * when it is none.
 *
 * @example
 * ```ts
 * toMilliseconds("15m"); // 900000
 * ```
 */
export const toMilliseconds = (
  duration: Duration,
  subject = "A duration",
): number => {
  if (!is.duration(duration)) {
    throw new ShiftError({
      code: "INVALID_CONFIGURATION",
      message: `${subject} must be a duration such as "20s": a number and then ms, s, m, h or d.`,
    });
  }

  return ms(duration);
};
