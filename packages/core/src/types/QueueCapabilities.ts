/**
 * Honest storage capabilities; only database scope coordinates separate
 * processes.
 *
 * @example
 * ```ts
 * const capabilities: QueueCapabilities = {
 *   persistence: "durable",
 *   coordination: "database",
 *   changeHints: "local",
 * };
 * ```
 */
export type QueueCapabilities = {
  persistence: "durable" | "ephemeral";
  coordination: "process" | "database";
  changeHints: "local" | "external" | "none";
};
