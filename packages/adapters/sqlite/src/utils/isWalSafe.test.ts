import { expect, test } from "vitest";

import { isWalSafe } from "src/utils/isWalSafe";

test("WAL safety recognizes fixed branches without trusting intervening releases", () => {
  for (const source of [
    "2026-03-05 01:38:19 863c171b", // 3.44.6
    "2026-03-05 01:44:06 c7facf7a", // 3.50.7
    "2026-03-13 10:38:09 737ae4a3", // 3.51.3
    "2026-07-24 19:02:57 bf7c7f30", // 3.53.4, in op-sqlite 18.2.5
  ]) {
    expect(isWalSafe(source)).toBe(true);
  }

  for (const source of [
    "2023-11-24 11:41:44 ebead0e7", // 3.44.2
    "2025-07-17 13:25:10 3ce993b8", // 3.50.3, in expo-sqlite 57.0.3
    "2026-01-09 17:27:48 b270f833", // 3.51.2
  ]) {
    expect(isWalSafe(source)).toBe(false);
  }
});

test("a source id that names no day is not trusted", () => {
  for (const source of ["", "vendor", "3.53.4", "20260724 bf7c7f30"]) {
    expect(isWalSafe(source)).toBe(false);
  }
});
