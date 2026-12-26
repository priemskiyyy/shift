import type { JobBlocker } from "src/types/JobBlocker";
import type { StoredJob } from "src/types/StoredJob";

export const getNetworkBlockers = (job: StoredJob): JobBlocker[] => {
  const required = job.policy.constraints.network;

  if (required === null) {
    return [];
  }

  return [{ kind: "network", required, verification: "preflight-required" }];
};
