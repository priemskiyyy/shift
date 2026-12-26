import type { ShiftRuntime } from "src/types/ShiftRuntime";

/** A `ShiftRuntime` with a clock and an application state the test controls. */
export type MockRuntime = ShiftRuntime & {
  /** Sets the application state and notifies its subscribers. */
  setAppState: (state: ReturnType<ShiftRuntime["appState"]>) => void;
  /** How many timers are waiting. */
  pendingTimers: () => number;
  /** Lets every promise that can settle settle. */
  flush: () => Promise<void>;
  /** Moves both clocks forward, firing each timer that falls due in order. */
  advance: (milliseconds: number) => Promise<void>;
};
