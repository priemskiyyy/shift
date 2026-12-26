import { expect, test } from "vitest";

import { toMilliseconds } from "src/utils/internal/options/toMilliseconds";
import { durationSchema } from "src/utils/internal/schema/durationSchema";
import { submissionOptionsSchema } from "src/utils/internal/schema/submissionOptionsSchema";

test("durations normalize every supported unit, including fractional units", () => {
  expect(durationSchema.parse({ milliseconds: 12 })).toBe(12);
  expect(durationSchema.parse({ seconds: 0.25 })).toBe(250);
  expect(durationSchema.parse({ minutes: 1.5 })).toBe(90_000);
  expect(durationSchema.parse({ hours: 2 })).toBe(7_200_000);
  expect(durationSchema.parse({ days: 1 })).toBe(86_400_000);
  expect(toMilliseconds({ seconds: 0 })).toBe(0);
  expect(toMilliseconds({})).toBe(0);
});

test("a duration is the sum of its units, from days down to milliseconds", () => {
  expect(durationSchema.parse({ minutes: 1, seconds: 30 })).toBe(90_000);
  expect(
    durationSchema.parse({
      days: 1,
      hours: 1,
      minutes: 1,
      seconds: 1,
      milliseconds: 1,
    }),
  ).toBe(90_061_001);
});

test("toMilliseconds refuses a non-finite or unsafe total as INVALID_CONFIGURATION", () => {
  expect(toMilliseconds({ minutes: 2 })).toBe(120_000);
  expect(() => toMilliseconds({ seconds: NaN })).toThrow(
    expect.objectContaining({ code: "INVALID_CONFIGURATION" }),
  );
  expect(() => toMilliseconds({ days: Number.MAX_SAFE_INTEGER })).toThrow(
    expect.objectContaining({ code: "INVALID_CONFIGURATION" }),
  );
});

test("fractional units that are whole milliseconds survive floating point error", () => {
  expect(durationSchema.parse({ seconds: 1.005 })).toBe(1005);
  expect(durationSchema.parse({ seconds: 2.01 })).toBe(2010);
  expect(durationSchema.parse({ minutes: 1.07 })).toBe(64_200);
});

test("submission timing has one normalized shape and rejects unsafe durations", () => {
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
    submissionOptionsSchema.parse({ timing: { delay: { seconds: 0.25 } } })
      .timing.delay,
  ).toBe(250);

  for (const delay of [
    { seconds: -1 },
    { days: Number.MAX_SAFE_INTEGER },
    { seconds: Infinity },
    { milliseconds: 0.1 },
  ]) {
    expect(() =>
      submissionOptionsSchema.parse({ timing: { delay } }),
    ).toThrow();
  }

  expect(() => toMilliseconds({ milliseconds: 0.1 })).toThrow(
    expect.objectContaining({ code: "INVALID_CONFIGURATION" }),
  );
});
