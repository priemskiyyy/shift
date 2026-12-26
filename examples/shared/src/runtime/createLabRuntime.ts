import type { ShiftRuntime } from "@priemskiyyy/shift";
import type { Store } from "../types/Store";
import { createStore } from "../utils/createStore";

/** Wraps a runtime so the lab can move wall time forward and expire leases on demand. */
export const createLabRuntime = (base: ShiftRuntime) => {
  const skew: Store<number> = createStore(0);

  const runtime: ShiftRuntime = {
    ...base,
    now: () => base.now() + skew.get(),
  };

  return {
    runtime,
    /** How far wall time is ahead of the platform clock, in milliseconds. */
    skew,
    skip: (milliseconds: number) => {
      skew.set(skew.get() + milliseconds);
    },
  };
};
