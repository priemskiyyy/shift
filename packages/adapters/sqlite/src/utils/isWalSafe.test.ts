import { expect, test } from "vitest";

import { isWalSafe } from "src/utils/isWalSafe";

test("WAL safety recognizes fixed branches without trusting intervening releases", () => {
  for (const version of ["3.44.6", "3.50.7", "3.51.3", "3.52.0"]) {
    expect(isWalSafe(version)).toBe(true);
  }

  for (const version of [
    "3.44.5",
    "3.45.0",
    "3.49.9",
    "3.50.6",
    "3.51.2",
    "3.51.3-vendor",
    "4.0.0",
  ]) {
    expect(isWalSafe(version)).toBe(false);
  }
});
