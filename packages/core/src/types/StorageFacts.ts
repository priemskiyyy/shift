/**
 * What open storage reports about itself, such as the engine version and
 * journal mode: evidence to read on a device, not configuration.
 *
 * @example
 * ```ts
 * const { facts } = jobs.storage;
 *
 * if (facts !== null) {
 *   console.log(facts.version, facts.journal);
 * }
 * ```
 */
export type StorageFacts = Record<string, string | number | boolean>;
