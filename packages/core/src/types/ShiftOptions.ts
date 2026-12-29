import type { Duration } from "src/types/Duration";
import type { QueueAdapter } from "src/types/QueueAdapter";
import type { ReachLike } from "src/types/ReachLike";
import type { SchedulerAdapter } from "src/types/SchedulerAdapter";
import type { ShiftRuntime } from "src/types/ShiftRuntime";
import type { TaskDefinition } from "src/types/TaskDefinition";

/**
 * Cold construction options.
 *
 * @example
 * ```ts
 * new Shift({ namespace: "uploads", tasks, runtime, queue });
 * ```
 */
export type ShiftOptions<TRegistry extends Record<string, TaskDefinition>> = {
  /** Names the queue inside storage: 1 to 200 characters. */
  namespace: string;
  /** The registry: each key is a task's identity. */
  tasks: TRegistry;
  /** Clocks, timers, randomness, identifiers, abort controllers and app state. */
  runtime: ShiftRuntime;
  /** Storage for jobs. */
  queue: QueueAdapter;
  /** Native callback transport for background delivery. */
  scheduler?: SchedulerAdapter;
  /** The application's `Reach`, which knows the network for `constraints.network`. A task that declares a constraint needs it. */
  network?: ReachLike;
  /** `concurrency` is the jobs running at once, 1 to 100, default 1. `capacity` is the jobs not yet settled, 1 to 1,000,000, default 10,000. Both are stored with the namespace, and the last Shift to open it sets them. */
  limits?: { concurrency?: number; capacity?: number };
  /** Prunes the payload of jobs settled longer ago than `payload`, at each `start()`. Off by default. */
  retention?: { payload: Duration };
  /** Requires a verified installation binding before claims. `identity: null` waits for `jobs.installation.verify()`; a string identity is presented as this runtime's identity at once. */
  installation?: { identity: string | null };
};
