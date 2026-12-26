import type { CandidateCursor } from "src/types/CandidateCursor";

/**
 * Where a candidate scan stopped, so the next page continues past a prefix that
 * could not be claimed.
 *
 * @example
 * ```ts
 * const scan: CandidateScan = {
 *   priority: 0,
 *   eligible: 0,
 *   sequence: 1,
 *   order: "priority",
 * };
 * ```
 */
export type CandidateScan = CandidateCursor & { order: "priority" | "oldest" };
