import type { NetInfoLike } from "src/types/NetInfoLike";

/** Options for `netInfo`. */
export type NetInfoOptions = {
  /** The `@react-native-community/netinfo` default export. */
  sdk: NetInfoLike;
  /** Pass `Platform.OS`. Only `"android"` reads NetInfo's expense flag as the system's metering answer. */
  platform: "ios" | "android" | "windows" | "macos" | "web";
  /** `"ignore"` trusts the link state alone, where NetInfo's reachability probe is blocked or still pending. Defaults to `"probe"`. */
  reachability?: "probe" | "ignore";
};
