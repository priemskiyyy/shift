import type { JobBlocker } from "src/types/JobBlocker";
import type { StoredJob } from "src/types/StoredJob";
import type { StoredOwner } from "src/types/StoredOwner";

export const getOwnerBlockers = (
  job: StoredJob,
  owner: StoredOwner | null,
): JobBlocker[] => {
  if (job.owner === null || owner?.state === "active") {
    return [];
  }

  return [{ kind: "owner", reason: owner?.state ?? "missing" }];
};
