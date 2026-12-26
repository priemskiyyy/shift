import type { createLabRuntime } from "./createLabRuntime";

/** The lab's clock: a runtime whose wall time the lab can move forward. */
export type LabClock = ReturnType<typeof createLabRuntime>;
