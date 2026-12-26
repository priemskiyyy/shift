import { expect, test } from "vitest";

import { FAIRNESS_INTERVAL } from "src/utils/constants/defaults";
import { isFairnessClaim } from "src/utils/internal/protocol/isFairnessClaim";

test("exactly every FAIRNESS_INTERVAL-th claim is the oldest-first refresh", () => {
  const refreshes = Array.from({ length: FAIRNESS_INTERVAL * 3 }, (_, claims) =>
    isFairnessClaim(claims),
  );

  expect(refreshes.filter((refresh) => refresh)).toHaveLength(3);
  expect(refreshes.indexOf(true)).toBe(FAIRNESS_INTERVAL - 1);
  expect(refreshes.lastIndexOf(true)).toBe(FAIRNESS_INTERVAL * 3 - 1);
});
