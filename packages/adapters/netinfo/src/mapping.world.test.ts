import type { NetworkEvidence } from "@priemskiyyy/shift";
import { expect, test } from "vitest";

import type { NetInfoOptions } from "src/types/NetInfoOptions";
import type { NetInfoStateLike } from "src/types/NetInfoStateLike";
import { readNetInfoEvidence } from "src/utils/readNetInfoEvidence";

type Platform = NetInfoOptions["platform"];

type Reported = {
  world: string;
  platform: Platform;
  state: NetInfoStateLike;
  probe: NetworkEvidence;
  ignore: NetworkEvidence;
};

const UNKNOWN: NetworkEvidence = { online: "unknown", unmetered: "unknown" };
const OFFLINE: NetworkEvidence = { online: false, unmetered: false };

// Every state the NetInfo 12.0.1 sources can hand over, and the evidence each must give:
// Android reads isActiveNetworkMetered() and a validated network; iOS marks only a
// cellular link expensive and probes reachability from JavaScript; the web reads the
// browser's data-saver flag.
const WORLD: Reported[] = [
  {
    world: "Android Wi-Fi, validated",
    platform: "android",
    state: {
      type: "wifi",
      isConnected: true,
      isInternetReachable: true,
      details: { isConnectionExpensive: false },
    },
    probe: { online: true, unmetered: true },
    ignore: { online: true, unmetered: true },
  },
  {
    world: "Android cellular, metered",
    platform: "android",
    state: {
      type: "cellular",
      isConnected: true,
      isInternetReachable: true,
      details: { isConnectionExpensive: true },
    },
    probe: { online: true, unmetered: false },
    ignore: { online: true, unmetered: false },
  },
  {
    world: "Android Wi-Fi marked metered, as a phone hotspot is",
    platform: "android",
    state: {
      type: "wifi",
      isConnected: true,
      isInternetReachable: true,
      details: { isConnectionExpensive: true },
    },
    probe: { online: true, unmetered: false },
    ignore: { online: true, unmetered: false },
  },
  {
    world: "Android Wi-Fi not validated, as behind a captive portal",
    platform: "android",
    state: {
      type: "wifi",
      isConnected: true,
      isInternetReachable: false,
      details: { isConnectionExpensive: false },
    },
    probe: UNKNOWN,
    ignore: { online: true, unmetered: true },
  },
  {
    world: "Android transport NetInfo does not name, with a validated network",
    platform: "android",
    state: {
      type: "unknown",
      isConnected: false,
      isInternetReachable: true,
      details: null,
    },
    probe: UNKNOWN,
    ignore: UNKNOWN,
  },
  {
    world: "Android without a network",
    platform: "android",
    state: {
      type: "none",
      isConnected: false,
      isInternetReachable: false,
      details: null,
    },
    probe: OFFLINE,
    ignore: OFFLINE,
  },
  {
    world: "iOS Wi-Fi, probe answered",
    platform: "ios",
    state: {
      type: "wifi",
      isConnected: true,
      isInternetReachable: true,
      details: { isConnectionExpensive: false },
    },
    probe: { online: true, unmetered: "unknown" },
    ignore: { online: true, unmetered: "unknown" },
  },
  {
    world: "iOS cellular",
    platform: "ios",
    state: {
      type: "cellular",
      isConnected: true,
      isInternetReachable: true,
      details: { isConnectionExpensive: true },
    },
    probe: { online: true, unmetered: false },
    ignore: { online: true, unmetered: false },
  },
  {
    world: "iOS Wi-Fi in a cold wake, probe not run yet",
    platform: "ios",
    state: {
      type: "wifi",
      isConnected: true,
      isInternetReachable: null,
      details: { isConnectionExpensive: false },
    },
    probe: UNKNOWN,
    ignore: { online: true, unmetered: "unknown" },
  },
  {
    world: "iOS Wi-Fi, probe failed",
    platform: "ios",
    state: {
      type: "wifi",
      isConnected: true,
      isInternetReachable: false,
      details: { isConnectionExpensive: false },
    },
    probe: UNKNOWN,
    ignore: { online: true, unmetered: "unknown" },
  },
  {
    world: "iOS without a route",
    platform: "ios",
    state: {
      type: "none",
      isConnected: false,
      isInternetReachable: false,
      details: null,
    },
    probe: OFFLINE,
    ignore: OFFLINE,
  },
  {
    world: "web without the Connection API, online",
    platform: "web",
    state: {
      type: "other",
      isConnected: true,
      isInternetReachable: true,
      details: { isConnectionExpensive: false },
    },
    probe: { online: true, unmetered: "unknown" },
    ignore: { online: true, unmetered: "unknown" },
  },
  {
    world: "web with the data saver on",
    platform: "web",
    state: {
      type: "wifi",
      isConnected: true,
      isInternetReachable: true,
      details: { isConnectionExpensive: true },
    },
    probe: { online: true, unmetered: false },
    ignore: { online: true, unmetered: false },
  },
  {
    world: "web offline",
    platform: "web",
    state: {
      type: "none",
      isConnected: false,
      isInternetReachable: false,
      details: null,
    },
    probe: OFFLINE,
    ignore: OFFLINE,
  },
  {
    world: "the state NetInfo starts from, before any native report",
    platform: "android",
    state: {
      type: "unknown",
      isConnected: null,
      isInternetReachable: null,
      details: null,
    },
    probe: UNKNOWN,
    ignore: UNKNOWN,
  },
  {
    world: "a connected link that reports no details",
    platform: "android",
    state: {
      type: "vpn",
      isConnected: true,
      isInternetReachable: true,
      details: null,
    },
    probe: { online: true, unmetered: "unknown" },
    ignore: { online: true, unmetered: "unknown" },
  },
  {
    world: "a connected link whose details omit the expense flag",
    platform: "android",
    state: {
      type: "other",
      isConnected: true,
      isInternetReachable: true,
      details: {},
    },
    probe: { online: true, unmetered: "unknown" },
    ignore: { online: true, unmetered: "unknown" },
  },
];

for (const { world, platform, state, probe, ignore } of WORLD) {
  test(world, () => {
    expect(
      readNetInfoEvidence(state, { platform, reachability: "probe" }),
    ).toEqual(probe);
    expect(
      readNetInfoEvidence(state, { platform, reachability: "ignore" }),
    ).toEqual(ignore);
  });
}

test("no NetInfo state turns an ambiguous report into offline, or a hint into more", () => {
  const types = [
    "none",
    "unknown",
    "wifi",
    "cellular",
    "vpn",
    "other",
    "bogus",
  ];

  const flags = [true, false, null];
  const platforms: Platform[] = ["ios", "android", "windows", "macos", "web"];
  const expenses = [true, false, undefined];

  for (const platform of platforms) {
    for (const type of types) {
      for (const isConnected of flags) {
        for (const isInternetReachable of flags) {
          for (const expense of expenses) {
            const state: NetInfoStateLike = {
              type,
              isConnected,
              isInternetReachable,
              details:
                expense === undefined
                  ? null
                  : { isConnectionExpensive: expense },
            };

            const label = `${platform} ${JSON.stringify(state)}`;

            const probe = readNetInfoEvidence(state, {
              platform,
              reachability: "probe",
            });

            const ignore = readNetInfoEvidence(state, {
              platform,
              reachability: "ignore",
            });

            for (const evidence of [probe, ignore]) {
              if (evidence.online === false) {
                expect(type, label).toBe("none");
                expect(isConnected, label).toBe(false);
              }

              if (evidence.online === true) {
                expect(isConnected, label).toBe(true);
              }

              if (evidence.unmetered === true) {
                expect(evidence.online, label).toBe(true);
                expect(platform, label).toBe("android");
                expect(expense, label).toBe(false);
              }

              if (evidence.unmetered === false && evidence.online === true) {
                expect(expense, label).toBe(true);
              }
            }

            if (probe.online === true) {
              expect(isInternetReachable, label).toBe(true);
            }

            const flipped = readNetInfoEvidence(
              { ...state, isInternetReachable: !isInternetReachable },
              { platform, reachability: "ignore" },
            );

            expect(flipped, label).toEqual(ignore);
          }
        }
      }
    }
  }
});
