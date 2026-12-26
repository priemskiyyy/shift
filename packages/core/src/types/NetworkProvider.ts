import type { NetworkEvidence } from "src/types/NetworkEvidence";

/**
 * Passive network evidence, separate from native enforcement. `read` is
 * bounded to one second before every claim of a gated job, and `subscribe`
 * tells Shift to look again.
 *
 * @example
 * ```ts
 * new Shift({ network: netInfo({ sdk: NetInfo, platform: Platform.OS }), ...options });
 * ```
 */
export type NetworkProvider = {
  read: () => Promise<NetworkEvidence>;
  subscribe: (listener: () => void) => () => void;
};
