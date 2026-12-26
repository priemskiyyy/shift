import type { ShiftError } from "src/utils/ShiftError";

/**
 * A snapshot of something loaded from storage: `uninitialized` before the first
 * read, `loading`, `ready` with a value, `missing`, `error` with the
 * `ShiftError` and the last good value, or `disposed`. Reading never runs a job.
 *
 * @example
 * ```ts
 * if (snapshot.status === "ready") {
 *   render(snapshot.value);
 * }
 * ```
 */
export type Observed<TValue> =
  | { status: "uninitialized" }
  | { status: "loading" }
  | { status: "ready"; value: TValue }
  | { status: "missing" }
  | { status: "error"; error: ShiftError; previous: TValue | null }
  | { status: "disposed"; previous: TValue | null };
