/**
 * The day SQLite put its WAL reset fix on its two backport branches, two days
 * after the trunk. No release built since then lacks it: 3.44.6, 3.50.7, 3.51.3.
 */
const WAL_RESET_FIX = "2026-03-05";

/**
 * A day, a time and the SHA3-256 of the code, whose end a maker of a changed
 * build replaces. Turso, a rewrite, puts the day of its build and a Git commit.
 */
const SQLITE_SOURCE = /^\d{4}-\d{2}-\d{2} [\d:]{8} [\da-f]{60}/;

/**
 * Asks `sqlite_source_id()`, which begins with the day of the code, and not the
 * version. In an iOS app with expo-sqlite and op-sqlite both libraries report
 * the version of one of them, so an engine without the fix can look repaired.
 */
export const isWalSafe = (source: string): boolean =>
  SQLITE_SOURCE.test(source) && source >= WAL_RESET_FIX;
