import type { createDispatch } from "src/shift/createDispatch";
import type { DispatchMode } from "src/shift/DispatchMode";

/**
 * Everything one running app needs: the Shift, its backend, the crew session and the lab clock.
 * The native file defines it and `createDispatch.web.ts` must return the same shape.
 */
export type Dispatch = Omit<ReturnType<typeof createDispatch>, "mode"> & {
  mode: DispatchMode;
};
