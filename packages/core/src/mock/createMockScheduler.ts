import type { Duration } from "src/types/Duration";
import type { SchedulerAdapter } from "src/types/SchedulerAdapter";
import type { SchedulerHost } from "src/types/SchedulerHost";
import type { SchedulerObservation } from "src/types/SchedulerObservation";
import { toMilliseconds } from "src/utils/internal/options/toMilliseconds";
import { ShiftError } from "src/utils/ShiftError";

/**
 * Explicit native callback delivery for tests; defining and registering never
 * deliver work.
 *
 * @example
 * ```ts
 * const scheduler = createMockScheduler();
 * const jobs = new Shift({
 *   namespace: "app",
 *   runtime,
 *   queue,
 *   scheduler,
 *   tasks,
 * });
 * jobs.background.define();
 * await scheduler.controls.deliver({ budget: { seconds: 5 } });
 * ```
 */
export const createMockScheduler = () => {
  let host: SchedulerHost | null = null;
  let registered = false;
  let availability: SchedulerObservation["availability"] = "available";

  const inspect = async (): Promise<SchedulerObservation> => ({
    availability,
    registered,
    interval: null,
    inspected: host?.runtime.now() ?? 0,
    expiration: "native",
    issues: [],
  });

  const controls = {
    registered: () => registered,
    availability: (value: SchedulerObservation["availability"]) => {
      availability = value;
    },
    deliver: async (
      options: { budget?: Duration; signal?: AbortSignal } = {},
    ) => {
      if (host === null) {
        throw new ShiftError({
          code: "UNAVAILABLE",
          message: "No callback host is defined.",
        });
      }

      return host.handle({
        id: host.runtime.randomUUID(),
        source: "native",
        signal: options.signal ?? host.runtime.createAbortController().signal,
        budget: toMilliseconds(options.budget ?? { seconds: 20 }),
      });
    },
  };

  const adapter: SchedulerAdapter = {
    kind: "mock",
    signature: "mock-v1",
    define: (current) => {
      if (host !== null && host !== current) {
        throw new ShiftError({
          code: "INVALID_CONFIGURATION",
          message: "The scheduler already has a live host.",
        });
      }

      host = current;

      return {
        inspect,
        reconcile: async (intent) => {
          registered = intent.enabled && availability === "available";

          return inspect();
        },
        dispose: () => {
          host = null;
        },
      };
    },
  };

  return { ...adapter, controls };
};
