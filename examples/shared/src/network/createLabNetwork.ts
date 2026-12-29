import type { ReachLike, ReachStateLike } from "@priemskiyyy/shift";
import type { FieldApiLab } from "../types/FieldApi";
import type { Store } from "../types/Store";

const OFFLINE: ReachStateLike = {
  connection: { status: "disconnected" },
  internet: { status: "offline" },
  cost: { metered: null },
  evidence: {
    "connection.status": { status: "current" },
    "internet.status": { status: "current" },
  },
};

/** Wraps the application's Reach so the lab can take the device offline: Shift then waits, instead of sending and failing. */
export const createLabNetwork = (
  base: ReachLike,
  lab: Store<FieldApiLab>,
): ReachLike => ({
  start: base.start,
  refresh: base.refresh,
  state: {
    get: () => {
      if (lab.get().offline) {
        return OFFLINE;
      }

      return base.state.get();
    },
    subscribe: (listener) => {
      const unsubscribeBase = base.state.subscribe(listener);
      const unsubscribeLab = lab.subscribe(listener);

      return () => {
        unsubscribeBase();
        unsubscribeLab();
      };
    },
  },
});
