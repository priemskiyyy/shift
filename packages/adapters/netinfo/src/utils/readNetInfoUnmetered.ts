import type { NetworkEvidence } from "@priemskiyyy/shift";

import type { NetInfoStateLike } from "src/types/NetInfoStateLike";
import type { NetInfoProfile } from "src/types/internal/NetInfoProfile";

/** An expensive link is metered everywhere; one that is not is unmetered only on Android, where NetInfo asks the system, and unknown on iOS, where the flag means cellular. */
export const readNetInfoUnmetered = (
  { details }: NetInfoStateLike,
  { platform }: NetInfoProfile,
): NetworkEvidence["unmetered"] => {
  const expensive = details?.isConnectionExpensive;

  if (typeof expensive !== "boolean") {
    return "unknown";
  }

  if (expensive) {
    return false;
  }

  if (platform === "android") {
    return true;
  }

  return "unknown";
};
