import type { NetInfoStateLike } from "src/types/NetInfoStateLike";

/**
 * The part of `@react-native-community/netinfo` the adapter calls. Pass the
 * default export.
 *
 * @example
 * ```ts
 * import NetInfo from "@react-native-community/netinfo";
 *
 * const sdk: NetInfoLike = NetInfo;
 * ```
 */
export type NetInfoLike = {
  fetch: () => Promise<NetInfoStateLike>;
  addEventListener: (listener: (state: NetInfoStateLike) => void) => () => void;
};
