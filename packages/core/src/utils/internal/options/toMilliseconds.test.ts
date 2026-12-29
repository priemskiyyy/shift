import { expect, test } from "vitest";

import { TIMER_LIMIT } from "src/utils/constants/limits";
import { toMilliseconds } from "src/utils/internal/options/toMilliseconds";
import { toTimerMilliseconds } from "src/utils/internal/options/toTimerMilliseconds";
import { parseOption } from "src/utils/internal/schema/parseOption";
import { submissionOptionsSchema } from "src/utils/internal/schema/submissionOptionsSchema";

const INVALID = expect.objectContaining({ code: "INVALID_CONFIGURATION" });

test("a duration is a number and one of five units", () => {
  expect(toMilliseconds("12ms")).toBe(12);
  expect(toMilliseconds("0.25s")).toBe(250);
  expect(toMilliseconds("1.5m")).toBe(90_000);
  expect(toMilliseconds("2h")).toBe(7_200_000);
  expect(toMilliseconds("1d")).toBe(86_400_000);
  expect(toMilliseconds("0s")).toBe(0);
});

test("a fraction that is a whole number of milliseconds survives floating point error", () => {
  expect(toMilliseconds("1.005s")).toBe(1005);
  expect(toMilliseconds("2.01s")).toBe(2010);
  expect(toMilliseconds("1.07m")).toBe(64_200);
});

test("what is no duration is refused in words that name the option and an example", () => {
  // What a caller without TypeScript may pass, the object of 0.1.0-rc.1 among it.
  const others: Parameters<typeof toMilliseconds>[] = JSON.parse(
    '[["20 s"], ["soon"], [20], ["20"], ["1w"], [""], [null], [{ "seconds": 20 }]]',
  );

  for (const [duration] of others) {
    expect(() => toMilliseconds(duration, "The run budget")).toThrow(INVALID);
  }

  expect(() => toMilliseconds("-1s", "The run budget")).toThrow(
    /^The run budget must be a duration such as "20s": a number and then ms, s, m, h or d\.$/,
  );
  expect(() => toMilliseconds(`${Number.MAX_SAFE_INTEGER}d`)).toThrow(INVALID);
});

test("a duration for a host timer ends where the timer does", () => {
  expect(toTimerMilliseconds(`${TIMER_LIMIT}ms`, "The wait")).toBe(TIMER_LIMIT);
  expect(() => toTimerMilliseconds(`${TIMER_LIMIT + 1}ms`, "The wait")).toThrow(
    INVALID,
  );
});

test("submission timing has one normalized shape and rejects what is no duration", () => {
  expect(submissionOptionsSchema.parse({})).toEqual({
    timing: { delay: 0, notBefore: null, expires: null },
    priority: 0,
  });
  expect(
    submissionOptionsSchema.parse({
      timing: { notBefore: 123, expires: { at: 456 } },
    }).timing,
  ).toEqual({ delay: 0, notBefore: 123, expires: 456 });
  expect(
    submissionOptionsSchema.parse({ timing: { delay: "0.25s" } }).timing.delay,
  ).toBe(250);

  for (const delay of ["-1s", "1 s", "Infinitys", 1000, { seconds: 1 }]) {
    expect(
      submissionOptionsSchema.safeParse({ timing: { delay } }).success,
    ).toBe(false);
  }
});

test("a wrong submission timing is refused at the key that is wrong", () => {
  for (const [timing, where] of [
    [{ notBefore: "soon" }, "timing.notBefore"],
    [{ notBefore: undefined }, "timing.notBefore"],
    [{ delay: "1s", notBefore: 5000 }, "timing.notBefore"],
    [{ delay: 5 }, "timing.delay"],
    [{ delay: "1s", secs: 1 }, "timing (unknown secs)"],
  ]) {
    expect(() =>
      parseOption(
        submissionOptionsSchema,
        { timing },
        { code: "VALIDATION", message: "Not valid." },
      ),
    ).toThrow(`Not valid at ${where}.`);
  }
});
