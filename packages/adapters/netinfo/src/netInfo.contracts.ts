import type { NetworkProvider } from "@priemskiyyy/shift";
import type NetInfo from "@react-native-community/netinfo";
import type { NetInfoState } from "@react-native-community/netinfo";
import type { Platform } from "react-native";
import { expectTypeOf } from "vitest";

import { netInfo } from "src/netInfo";
import type { NetInfoLike } from "src/types/NetInfoLike";
import type { NetInfoOptions } from "src/types/NetInfoOptions";
import type { NetInfoStateLike } from "src/types/NetInfoStateLike";

declare const sdk: typeof NetInfo;

expectTypeOf(sdk).toExtend<NetInfoLike>();
expectTypeOf<NetInfoState>().toExtend<NetInfoStateLike>();
expectTypeOf<typeof Platform.OS>().toExtend<NetInfoOptions["platform"]>();
expectTypeOf(
  netInfo({ sdk, platform: "ios" }),
).toEqualTypeOf<NetworkProvider>();

// @ts-expect-error The NetInfo module is required; Shift never imports it.
export const withoutSdk = netInfo({ platform: "android" });

// @ts-expect-error The platform decides what the expense flag means, so it is never guessed.
export const withoutPlatform = netInfo({ sdk });

export const notNetInfo = netInfo({
  // @ts-expect-error An object that cannot fetch a state is not NetInfo.
  sdk: { addEventListener: () => () => {} },
  platform: "ios",
});

export const wrongReachability = netInfo({
  sdk,
  platform: "ios",
  // @ts-expect-error Reachability is probed or ignored, never disabled from here.
  reachability: "off",
});
