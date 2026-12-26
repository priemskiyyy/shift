import type { NetworkProvider } from "src/types/NetworkProvider";

/**
 * A provider over a fake source, with the two hooks the conformance suite
 * needs to drive and observe that source.
 *
 * @example
 * ```ts
 * const harness: NetworkProviderHarness = {
 *   provider: netInfo({ sdk: fake.sdk, platform: "android" }),
 *   change: () => fake.emit(CELLULAR_STATE),
 *   listeners: fake.listenerCount,
 * };
 * ```
 */
export type NetworkProviderHarness = {
  provider: NetworkProvider;
  /** Moves the fake source to another connection and tells every listener it holds. */
  change: () => void;
  /** How many listeners the fake source holds now. */
  listeners: () => number;
};
