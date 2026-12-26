import type { QueueCapabilities } from "@priemskiyyy/shift/adapter";

/** BEGIN IMMEDIATE coordinates all connections to the same durable database. */
export const SQLITE_CAPABILITIES = Object.freeze({
  persistence: "durable",
  coordination: "database",
  changeHints: "local",
} satisfies QueueCapabilities);
