import type { NetworkEvidence } from "@priemskiyyy/shift";

/** NetInfo's explicit `none`: no connection, so no unmetered one either. */
export const OFFLINE_EVIDENCE: NetworkEvidence = Object.freeze<NetworkEvidence>(
  { online: false, unmetered: false },
);

/** A report that is ambiguous, or does not yet say the link works. */
export const UNKNOWN_EVIDENCE: NetworkEvidence = Object.freeze<NetworkEvidence>(
  { online: "unknown", unmetered: "unknown" },
);
