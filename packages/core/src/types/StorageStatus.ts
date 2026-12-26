import type { ShiftError } from "src/utils/ShiftError";

/**
 * Whether storage is open. `error` carries the `ShiftError` that kept it from
 * opening, so a screen can say why.
 *
 * @example
 * ```ts
 * const storage = jobs.status.get();
 *
 * if (storage.status === "error") {
 *   showFailure(storage.error.code);
 * }
 * ```
 */
export type StorageStatus =
  | { status: "uninitialized" }
  | { status: "opening" }
  | { status: "ready" }
  | { status: "error"; error: ShiftError }
  | { status: "disposed" };
