import type { ScanFlow } from "src/types/internal/ScanFlow";
import type { MutationResult } from "src/types/MutationResult";

type Refusal = Exclude<MutationResult, { status: "applied" }>;

// What one refused claim tells the scan: pass over it, restart from the best job, or stop because no other candidate can pass either.
const REACTIONS = {
  compatibility: "continue",
  state: "continue",
  payload: "continue",
  delayed: "continue",
  expired: "continue",
  "fairness-refresh": "rescan",
  "scheduling-disabled": "stop",
  "installation-unverified": "stop",
  "owner-revoked": "continue",
  "owner-inactive": "continue",
  "namespace-concurrency": "stop",
} satisfies Record<
  Extract<Refusal, { status: "blocked" }>["reason"],
  "continue" | "rescan" | "stop"
>;

export const readRefusal = (refusal: Refusal, flow: ScanFlow) => {
  if (refusal.status === "stale") {
    return;
  }

  const reaction = REACTIONS[refusal.reason];

  if (reaction === "rescan") {
    flow.rescan = true;

    return;
  }

  if (reaction === "stop") {
    flow.stop = true;
  }
};
