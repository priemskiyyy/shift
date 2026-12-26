import type { Duration } from "src/types/Duration";
import { TIMER_LIMIT } from "src/utils/constants/limits";
import { toMilliseconds } from "src/utils/internal/options/toMilliseconds";
import { ShiftError } from "src/utils/ShiftError";

/** Converts a duration a host timer will count down, and refuses one longer than a timer holds. */
export const toTimerMilliseconds = (
  duration: Duration,
  subject: string,
): number => {
  const milliseconds = toMilliseconds(duration, subject);

  if (milliseconds > TIMER_LIMIT) {
    throw new ShiftError({
      code: "INVALID_CONFIGURATION",
      message: `${subject} must be at most ${TIMER_LIMIT} milliseconds, about 24.8 days, the longest a host timer can wait.`,
    });
  }

  return milliseconds;
};
