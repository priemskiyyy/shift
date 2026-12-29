import type { ReachStateLike } from "src/types/ReachStateLike";

/**
 * The part of a `Reach` from `@priemskiyyy/reach` that Shift calls. Shift
 * takes leases of its own and releases them, and never disposes the Reach.
 *
 * @example
 * ```ts
 * const network: ReachLike = new Reach({
 *   adapter: netInfo({ sdk: NetInfo, platform: Platform.OS, internet: "ignore" }),
 * });
 * ```
 */
export type ReachLike = {
  start: () => { ready: Promise<void>; release: () => void };
  /** Asks the source itself. Shift reads what it found from `state`. */
  refresh: () => Promise<object>;
  state: {
    get: () => ReachStateLike;
    subscribe: (listener: () => void) => () => void;
  };
};
