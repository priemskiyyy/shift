import { testNetworkProvider } from "@priemskiyyy/shift/testing";
import { test } from "vitest";

import {
  CELLULAR_STATE,
  createFakeNetInfo,
  WIFI_STATE,
} from "src/fakeNetInfo.fixture";
import { netInfo } from "src/netInfo";
import type { NetInfoOptions } from "src/types/NetInfoOptions";

const PLATFORMS: Array<NetInfoOptions["platform"]> = ["ios", "android", "web"];
const REACHABILITIES: Array<"probe" | "ignore"> = ["probe", "ignore"];

for (const platform of PLATFORMS) {
  for (const reachability of REACHABILITIES) {
    testNetworkProvider({
      test: (name, run) => {
        test(`${platform} ${reachability}: ${name}`, run);
      },
      create: () => {
        const fake = createFakeNetInfo(WIFI_STATE);

        return {
          provider: netInfo({ sdk: fake.sdk, platform, reachability }),
          change: () => fake.emit(CELLULAR_STATE),
          listeners: fake.listenerCount,
        };
      },
    });
  }
}
