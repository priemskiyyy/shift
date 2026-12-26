/**
 * What a network provider can say about the connection right now. Each field
 * is `true`, `false` or `"unknown"`, and a task with `constraints.network` runs
 * only when the field it needs is exactly `true`.
 *
 * @example
 * ```ts
 * const evidence: NetworkEvidence = { online: true, unmetered: "unknown" };
 * ```
 */
export type NetworkEvidence = {
  /** An internet connection is available. */
  online: boolean | "unknown";
  /** The connection is not metered. Shift reads only the field a task needs, so report `true` only on a connection that is also online. */
  unmetered: boolean | "unknown";
};
