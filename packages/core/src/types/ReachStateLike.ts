/**
 * The facts of a Reach that Shift reads. A task with `constraints.network`
 * runs on a connection whose internet is online. When the source does not
 * look at the internet at all, so that its evidence is `unsupported`, the
 * connection alone is enough.
 *
 * @example
 * ```ts
 * const offline: ReachStateLike = {
 *   connection: { status: "disconnected" },
 *   internet: { status: "offline" },
 *   cost: { metered: null },
 *   evidence: {
 *     "connection.status": { status: "current" },
 *     "internet.status": { status: "current" },
 *   },
 * };
 * ```
 */
export type ReachStateLike = {
  connection: { status: "connected" | "disconnected" | "unknown" };
  internet: { status: "online" | "offline" | "unknown" };
  /** `null` when the source cannot tell. Only `false` lets an `unmetered` task run. */
  cost: { metered: boolean | null };
  evidence: Record<
    "connection.status" | "internet.status",
    { status: "current" | "unknown" | "unsupported" | "stale" | "error" }
  >;
};
