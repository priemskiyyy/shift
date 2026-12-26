import type { QueueCapabilities } from "src/types/QueueCapabilities";

/** Memory commits are atomic within this mock queue and disappear with the process. */
export const MOCK_QUEUE_CAPABILITIES = Object.freeze({
  persistence: "ephemeral",
  coordination: "process",
  changeHints: "local",
} satisfies QueueCapabilities);
