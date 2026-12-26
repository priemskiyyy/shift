/**
 * One bounded chance to run jobs, with the signal that ends it and the time it
 * may use.
 *
 * @example
 * ```ts
 * const report = await host.handle({
 *   id: eventId,
 *   source: "native",
 *   signal: controller.signal,
 *   budget: 20_000,
 * });
 * ```
 */
export type ExecutionOpportunity = {
  /** Identifies the opportunity. */
  id: string;
  /** A foreground opportunity needs the app to be active, and a native one comes from the scheduler. */
  source: "foreground" | "native";
  /** Aborts when the opportunity must end early. */
  signal: AbortSignal;
  /** Milliseconds the opportunity may use. */
  budget: number;
};
