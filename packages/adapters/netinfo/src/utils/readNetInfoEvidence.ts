import type { NetworkEvidence } from "@priemskiyyy/shift";

import type { NetInfoStateLike } from "src/types/NetInfoStateLike";
import type { NetInfoProfile } from "src/types/internal/NetInfoProfile";
import {
  OFFLINE_EVIDENCE,
  UNKNOWN_EVIDENCE,
} from "src/utils/constants/evidence";
import { readNetInfoUnmetered } from "src/utils/readNetInfoUnmetered";

/** Offline only for NetInfo's explicit `none`: a reachability of `false`, or the unnamed transport Android reports as `unknown`, is not a verdict. */
export const readNetInfoEvidence = (
  state: NetInfoStateLike,
  profile: NetInfoProfile,
): NetworkEvidence => {
  if (state.type === "none" && state.isConnected === false) {
    return OFFLINE_EVIDENCE;
  }

  if (state.isConnected !== true) {
    return UNKNOWN_EVIDENCE;
  }

  if (profile.reachability === "probe" && state.isInternetReachable !== true) {
    return UNKNOWN_EVIDENCE;
  }

  return { online: true, unmetered: readNetInfoUnmetered(state, profile) };
};
