import type { NetworkState, Reach } from "@priemskiyyy/reach";
import type { BrowserNative } from "@priemskiyyy/reach-browser";
import type { NetInfoLike } from "@priemskiyyy/reach-netinfo";
import { expectTypeOf } from "vitest";

import type { ReachLike } from "src/types/ReachLike";
import type { ReachStateLike } from "src/types/ReachStateLike";
import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { Shift } from "src/utils/Shift";

declare const reach: Reach<NetInfoLike, "api">;
declare const state: ReachStateLike;

expectTypeOf(reach).toExtend<ReachLike>();
expectTypeOf<Reach<BrowserNative>>().toExtend<ReachLike>();
expectTypeOf<NetworkState>().toExtend<ReachStateLike>();

// Every value that Reach knows is known here, so a new one is a decision and not a surprise.
expectTypeOf<ReachStateLike["connection"]["status"]>().toEqualTypeOf<
  NetworkState["connection"]["status"]
>();
expectTypeOf<ReachStateLike["internet"]["status"]>().toEqualTypeOf<
  NetworkState["internet"]["status"]
>();
expectTypeOf<ReachStateLike["cost"]["metered"]>().toEqualTypeOf<
  NetworkState["cost"]["metered"]
>();
expectTypeOf<
  ReachStateLike["evidence"]["internet.status"]["status"]
>().toEqualTypeOf<NetworkState["evidence"]["internet.status"]["status"]>();

const options = {
  namespace: "reach-types",
  runtime: createMockRuntime(),
  queue: createMockQueue(),
  tasks: {},
};

export const withReach = new Shift({ ...options, network: reach });

export const withProvider = new Shift({
  ...options,
  network: {
    // @ts-expect-error the network is a Reach, and no object that answers questions about it.
    read: async () => ({ online: true, unmetered: "unknown" }),
    subscribe: () => () => {},
  },
});

export const withCondition = new Shift({
  ...options,
  // @ts-expect-error a condition cannot open its source, which a wake finds closed.
  network: reach.condition({ internet: "online" }),
});

export const withAdapter = new Shift({
  ...options,
  // @ts-expect-error a state alone cannot be asked again.
  network: { start: reach.start, state: reach.state },
});

export const unknownMetering: ReachStateLike = {
  ...state,
  // @ts-expect-error metering that nobody knows is null and not a word.
  cost: { metered: "unknown" },
};

export const offline: ReachStateLike = {
  ...state,
  // @ts-expect-error a link is disconnected, and the internet is offline.
  connection: { status: "offline" },
};
