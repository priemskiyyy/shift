/**
 * One reason a job is not running right now. `explain()` lists every reason it
 * can see.
 *
 * @example
 * ```ts
 * const explanation = await jobs.job(id).explain();
 *
 * if (explanation.status === "ready") {
 *   console.log(explanation.blockers.map((blocker) => blocker.kind));
 * }
 * ```
 */
export type JobBlocker =
  | {
      kind: "task";
      reason: "unavailable" | "future-version" | "migration-required";
    }
  | { kind: "owner"; reason: "missing" | "paused" | "revoked" }
  | { kind: "installation"; reason: "unverified" }
  | {
      kind: "lifecycle";
      reason: "terminal" | "quarantined" | "leased" | "recovery-required";
    }
  | { kind: "timing"; reason: "delayed" | "expired" }
  | { kind: "capacity"; scope: "namespace" | "physical" }
  | { kind: "foreground"; reason: "inactive" | "stopped" }
  | {
      kind: "network";
      required: "online" | "unmetered";
      verification: "preflight-required";
    }
  | {
      kind: "scheduler";
      reason:
        "disabled" | "registration-missing" | "unobserved" | "unavailable";
    };
