import type { NetInfoOptions } from "src/types/NetInfoOptions";

export type NetInfoProfile = {
  platform: NetInfoOptions["platform"];
  reachability: "probe" | "ignore";
};
