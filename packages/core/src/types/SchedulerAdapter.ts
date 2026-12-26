import type { SchedulerDefinition } from "src/types/SchedulerDefinition";
import type { SchedulerHost } from "src/types/SchedulerHost";

/**
 * Callback transport and native registration; it cannot invoke handlers
 * directly.
 *
 * @example
 * ```ts
 * new Shift({ scheduler, queue, runtime, tasks, namespace });
 * ```
 */
export type SchedulerAdapter = {
  /** Names the scheduler in the stored intent, such as `expo-background-task`. */
  kind: string;
  /** A signature of the registration options. A callback is refused when the stored intent was made with another one. */
  signature: string;
  /** Installs the native callback for a host and returns the means to inspect, reconcile and release the registration. */
  define: (host: SchedulerHost) => SchedulerDefinition;
};
