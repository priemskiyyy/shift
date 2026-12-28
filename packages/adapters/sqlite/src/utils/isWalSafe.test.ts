import { expect, test } from "vitest";

import { isWalSafe } from "src/utils/isWalSafe";

const HASH = "bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc";

test("WAL safety recognizes fixed branches without trusting intervening releases", () => {
  for (const day of [
    "2026-03-05 01:38:19", // 3.44.6
    "2026-03-05 01:44:06", // 3.50.7
    "2026-03-13 10:38:09", // 3.51.3
    "2026-07-24 19:02:57", // 3.53.4, in op-sqlite 18.2.5
  ]) {
    expect(isWalSafe(`${day} ${HASH}`)).toBe(true);
  }

  for (const day of [
    "2023-11-24 11:41:44", // 3.44.2
    "2025-07-17 13:25:10", // 3.50.3, in expo-sqlite 57.0.3
    "2026-01-09 17:27:48", // 3.51.2
  ]) {
    expect(isWalSafe(`${day} ${HASH}`)).toBe(false);
  }
});

test("a build whose maker changed the code is judged by its day too", () => {
  // SQLite writes "alt1" or "alt2" over the end of the hash then.
  expect(isWalSafe(`2026-07-24 19:02:57 ${HASH.slice(0, 60)}alt1`)).toBe(true);
});

test("Turso is not SQLite: its day is that of its build, and its hash is one of Git", () => {
  expect(isWalSafe(`2026-04-06 14:09:34 ${HASH.slice(0, 40)}`)).toBe(false);
});

test("a source id that names no day is not trusted", () => {
  for (const source of ["", "vendor", "3.53.4", `20260724 ${HASH}`]) {
    expect(isWalSafe(source)).toBe(false);
  }
});
