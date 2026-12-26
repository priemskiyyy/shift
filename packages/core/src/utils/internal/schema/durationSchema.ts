import * as z from "zod";

const amount = z.number().finite().nonnegative().optional();

const toWholeMilliseconds = (milliseconds: number) => {
  const whole = Math.round(milliseconds);

  if (Math.abs(milliseconds - whole) < 1e-6) {
    return whole;
  }

  return milliseconds;
};

export const durationSchema = z
  .strictObject({
    milliseconds: amount,
    seconds: amount,
    minutes: amount,
    hours: amount,
    days: amount,
  })
  .transform((value) =>
    toWholeMilliseconds(
      (value.milliseconds ?? 0) +
        (value.seconds ?? 0) * 1000 +
        (value.minutes ?? 0) * 60_000 +
        (value.hours ?? 0) * 3_600_000 +
        (value.days ?? 0) * 86_400_000,
    ),
  )
  .pipe(z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER));
