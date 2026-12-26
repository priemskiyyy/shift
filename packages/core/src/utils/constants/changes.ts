import type { QueueChange } from "src/types/QueueChange";

/** The change that makes every observer read again; frozen because observers share it. */
export const UNKNOWN_CHANGE: QueueChange = Object.freeze({ kind: "unknown" });
