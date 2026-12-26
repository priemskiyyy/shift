import type { JobBlocker } from "src/types/JobBlocker";
import type { StoredNamespace } from "src/types/StoredNamespace";

export const getInstallationBlockers = (
  namespace: StoredNamespace,
  binding: string | null,
): JobBlocker[] => {
  const { requireBinding, installation } = namespace.configuration;

  if (requireBinding && (installation === null || installation !== binding)) {
    return [{ kind: "installation", reason: "unverified" }];
  }

  return [];
};
