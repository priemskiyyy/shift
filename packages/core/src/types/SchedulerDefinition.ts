import type { SchedulerIntent } from "src/types/SchedulerIntent";
import type { SchedulerObservation } from "src/types/SchedulerObservation";

/**
 * What a scheduler adapter hands Shift once it is defined: a way to inspect and
 * reconcile the native registration, and to let go of it.
 *
 * @example
 * ```ts
 * const definition = adapter.define(host);
 *
 * await definition.reconcile(intent);
 * definition.dispose();
 * ```
 */
export type SchedulerDefinition = {
  inspect: () => Promise<SchedulerObservation>;
  reconcile: (intent: SchedulerIntent) => Promise<SchedulerObservation>;
  dispose: () => void;
};
