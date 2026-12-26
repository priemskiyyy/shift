import { expect, test } from "vitest";

import type { JobState } from "src/types/JobState";
import { advanceCounter } from "src/utils/internal/protocol/advanceCounter";
import { isTerminal } from "src/utils/internal/protocol/isTerminal";

const settled: JobState[] = ["succeeded", "failed", "cancelled", "expired"];
const unsettled: JobState[] = ["queued", "blocked", "running", "quarantined"];

test("counters advance by one or by an increment and refuse to leave the safe range", () => {
  expect(advanceCounter(1)).toBe(2);
  expect(advanceCounter(1000, 5000)).toBe(6000);
  expect(() => advanceCounter(Number.MAX_SAFE_INTEGER)).toThrowError(
    expect.objectContaining({ code: "PROTOCOL" }),
  );
  expect(() => advanceCounter(0, -1)).toThrowError(
    expect.objectContaining({ code: "PROTOCOL" }),
  );
});

test("only settled states are terminal, and quarantine is not", () => {
  expect(settled.map((state) => isTerminal(state))).toEqual([
    true,
    true,
    true,
    true,
  ]);
  expect(unsettled.map((state) => isTerminal(state))).toEqual([
    false,
    false,
    false,
    false,
  ]);
});
