import type { JobBlocker } from "src/types/JobBlocker";
import type { StoredJob } from "src/types/StoredJob";
import { isTerminal } from "src/utils/internal/protocol/isTerminal";

type GetLifecycleBlockersOptions = {
  job: StoredJob;
  leased: boolean;
  valid: boolean;
};

export const getLifecycleBlockers = (
  options: GetLifecycleBlockersOptions,
): JobBlocker[] => {
  const { job, leased, valid } = options;

  if (isTerminal(job.lifecycle.state)) {
    return [{ kind: "lifecycle", reason: "terminal" }];
  }

  if (job.lifecycle.state === "quarantined") {
    return [{ kind: "lifecycle", reason: "quarantined" }];
  }

  if (leased) {
    return [
      { kind: "lifecycle", reason: valid ? "leased" : "recovery-required" },
    ];
  }

  return [];
};
