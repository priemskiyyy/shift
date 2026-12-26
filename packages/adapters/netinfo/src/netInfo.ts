import type { NetworkProvider } from "@priemskiyyy/shift";

import type { NetInfoOptions } from "src/types/NetInfoOptions";
import { readNetInfoEvidence } from "src/utils/readNetInfoEvidence";

/**
 * Preflight network evidence from NetInfo, never a native scheduling
 * guarantee. Unknown reachability and unknown metering stay unknown; pass
 * `reachability: "ignore"` to trust the link state alone. It borrows the
 * NetInfo the application set up and never configures it.
 *
 * @example
 * ```ts
 * import NetInfo from "@react-native-community/netinfo";
 * import { Platform } from "react-native";
 *
 * const network = netInfo({ sdk: NetInfo, platform: Platform.OS });
 * ```
 */
export const netInfo = ({
  sdk,
  platform,
  reachability = "probe",
}: NetInfoOptions): NetworkProvider => ({
  read: async () =>
    readNetInfoEvidence(await sdk.fetch(), { platform, reachability }),
  subscribe: (listener) => sdk.addEventListener(() => listener()),
});
