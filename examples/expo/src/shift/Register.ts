import type { createDispatch } from "src/shift/createDispatch";

// Registered once, next to the Shift, so every hook below is typed by the Dispatch registry.
declare module "@priemskiyyy/shift-react" {
  interface Register {
    shift: ReturnType<typeof createDispatch>["jobs"];
  }
}
