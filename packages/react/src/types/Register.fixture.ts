import type { createShift } from "src/hooks/shift.fixture";

// The binding's own tests use it as an application does: registered with the Shift they render.
declare module "src/types/Register" {
  interface Register {
    shift: ReturnType<typeof createShift>["jobs"];
  }
}
