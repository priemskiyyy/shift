import type { JobBlocker } from "src/types/JobBlocker";
import type { StoredNamespace } from "src/types/StoredNamespace";

type GetCapacityBlockersOptions = {
  namespace: StoredNamespace;
  leases: number;
  physicalAvailable: boolean;
};

export const getCapacityBlockers = (
  options: GetCapacityBlockersOptions,
): JobBlocker[] => {
  const { namespace, leases, physicalAvailable } = options;
  const blockers: JobBlocker[] = [];

  if (leases >= namespace.configuration.concurrency) {
    blockers.push({ kind: "capacity", scope: "namespace" });
  }

  if (!physicalAvailable) {
    blockers.push({ kind: "capacity", scope: "physical" });
  }

  return blockers;
};
