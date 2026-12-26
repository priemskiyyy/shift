import type { NetworkProvider } from "@priemskiyyy/shift";
import type { FieldApiLab } from "../types/FieldApi";
import type { Store } from "../types/Store";

/** Wraps the platform's network evidence so the lab can take the device offline: Shift then waits, instead of sending and failing. */
export const createLabNetwork = (
  base: NetworkProvider,
  lab: Store<FieldApiLab>,
): NetworkProvider => ({
  read: async () => {
    if (lab.get().offline) {
      return { online: false, unmetered: false };
    }

    return base.read();
  },
  subscribe: (listener) => {
    const unsubscribeBase = base.subscribe(listener);
    const unsubscribeLab = lab.subscribe(listener);

    return () => {
      unsubscribeBase();
      unsubscribeLab();
    };
  },
});
