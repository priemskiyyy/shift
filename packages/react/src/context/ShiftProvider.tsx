import type { PropsWithChildren } from "react";

import type { RegisteredShift } from "src/types/Register";
import { ShiftContext } from "src/context/ShiftContext";

/**
 * The props of `ShiftProvider`: the Shift it publishes and the tree that reads
 * it.
 *
 * @example
 * ```tsx
 * const props: ShiftProviderProps = { shift: jobs, children: <Application /> };
 * ```
 */
export type ShiftProviderProps = PropsWithChildren<{ shift: RegisteredShift }>;

/**
 * Publishes one Shift to the tree below and does nothing else: whoever
 * constructed it starts and disposes it, so mounting runs no job and
 * unmounting cancels none. Augment `Register` first, or TypeScript refuses a
 * Shift typed by its own tasks.
 *
 * @example
 * ```tsx
 * export const jobs = new Shift({ namespace: "app", tasks, queue, runtime });
 *
 * declare module "@priemskiyyy/shift-react" {
 *   interface Register {
 *     shift: typeof jobs;
 *   }
 * }
 *
 * <ShiftProvider shift={jobs}>
 *   <Application />
 * </ShiftProvider>
 * ```
 */
export const ShiftProvider = ({ shift, children }: ShiftProviderProps) => (
  <ShiftContext.Provider value={shift}>{children}</ShiftContext.Provider>
);
