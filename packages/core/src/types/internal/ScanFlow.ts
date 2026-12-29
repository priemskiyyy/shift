import type { NetworkGate } from "src/utils/internal/runtime/NetworkGate";

/** What one scan learns from its claims. */
export type ScanFlow = {
  /** A refusal that no other candidate can avoid, so scanning further only costs writes. */
  stop: boolean;
  /** A claim lost the fairness race, so the scan must restart from the best job. */
  rescan: boolean;
  /** The network as this opportunity reads it, or `null` without one. */
  network: NetworkGate | null;
  /** The source of the network failed or hung, so gated jobs wait for the next opportunity instead of each paying for another read. */
  networkFailed: boolean;
  /** Migrations that ran out of time in this opportunity. */
  slowMigrations: number;
  /** A run ended in this opportunity, so a later one only gets the rest of its budget. */
  shared: boolean;
  /** The monotonic time at which this opportunity could start its first job. */
  began: number;
  /** Shortened jobs that begin the next opportunity and not this one. */
  passedOver: Set<string>;
};
