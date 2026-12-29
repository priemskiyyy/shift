import { Reach } from "@priemskiyyy/reach";
import { netInfo } from "@priemskiyyy/reach-netinfo";
import type { NetInfoStateLike } from "@priemskiyyy/reach-netinfo";
import { expect, test } from "vitest";

import { accepted } from "src/mock/accepted";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

/** Modelled on NetInfo 12.0.1: a new listener hears the last known state at once, and `fetch` answers with it. */
const createFakeNetInfo = (state: NetInfoStateLike) => ({
  fetch: () => Promise.resolve(state),
  refresh: () => Promise.resolve(state),
  addEventListener: (listener: (state: NetInfoStateLike) => void) => {
    listener(state);

    return () => {};
  },
});

const run = async (
  state: NetInfoStateLike,
  platform: string,
  internet: "reported" | "ignore",
) => {
  const ran: string[] = [];

  const jobs = createShift({
    network: new Reach({
      adapter: netInfo({ sdk: createFakeNetInfo(state), platform, internet }),
    }),
    tasks: {
      online: task({
        constraints: { network: "online" },
        run: () => {
          ran.push("online");
        },
      }),
      unmetered: task({
        constraints: { network: "unmetered" },
        run: () => {
          ran.push("unmetered");
        },
      }),
    },
  });

  accepted(await jobs.task("online").enqueue());
  accepted(await jobs.task("unmetered").enqueue());
  await jobs.run();
  await jobs.dispose();

  return ran;
};

const NOTHING: string[] = [];

// The states that the iOS and Android sources of NetInfo 12.0.1 can hand over. Android reads
// isActiveNetworkMetered() and a validated network. iOS marks only a cellular link expensive and
// probes the internet from JavaScript.
const WORLD: {
  world: string;
  platform: "ios" | "android";
  state: NetInfoStateLike;
  reported: string[];
  ignore: string[];
}[] = [
  {
    world: "Android Wi-Fi, validated",
    platform: "android",
    state: {
      type: "wifi",
      isConnected: true,
      isInternetReachable: true,
      details: { isConnectionExpensive: false },
    },
    reported: ["online", "unmetered"],
    ignore: ["online", "unmetered"],
  },
  {
    world: "Android cellular, or a Wi-Fi marked metered, as a phone hotspot is",
    platform: "android",
    state: {
      type: "wifi",
      isConnected: true,
      isInternetReachable: true,
      details: { isConnectionExpensive: true },
    },
    reported: ["online"],
    ignore: ["online"],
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
    reported: NOTHING,
    ignore: ["online", "unmetered"],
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
    reported: NOTHING,
    ignore: NOTHING,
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
    reported: NOTHING,
    ignore: NOTHING,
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
    reported: ["online"],
    ignore: ["online"],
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
    reported: ["online"],
    ignore: ["online"],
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
    reported: ["online"],
    ignore: ["online"],
  },
  {
    world: "the state NetInfo starts from, before any native report",
    platform: "ios",
    state: {
      type: "unknown",
      isConnected: null,
      isInternetReachable: null,
      details: null,
    },
    reported: NOTHING,
    ignore: NOTHING,
  },
  {
    world: "Android Wi-Fi whose details omit the cost flag",
    platform: "android",
    state: {
      type: "wifi",
      isConnected: true,
      isInternetReachable: true,
      details: {},
    },
    reported: ["online"],
    ignore: ["online"],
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
    reported: NOTHING,
    ignore: ["online"],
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
    reported: NOTHING,
    ignore: ["online"],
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
    reported: NOTHING,
    ignore: NOTHING,
  },
];

for (const { world, platform, state, reported, ignore } of WORLD) {
  test(world, async () => {
    expect(await run(state, platform, "reported")).toEqual(reported);
    expect(await run(state, platform, "ignore")).toEqual(ignore);
  });
}
