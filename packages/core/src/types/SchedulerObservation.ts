/**
 * Observed scheduling facts, never a promised wake time.
 *
 * @example
 * ```ts
 * const observation = await definition.inspect();
 *
 * if (observation.registered === true) {
 *   console.log(observation.interval);
 * }
 * ```
 */
export type SchedulerObservation = {
  availability: "available" | "restricted" | "unavailable" | "unknown";
  registered: boolean | "unknown";
  interval: number | null;
  inspected: number;
  expiration: "native" | "soft-only";
  issues: string[];
};
