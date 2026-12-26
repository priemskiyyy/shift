import type { QueueCapabilities } from "src/types/QueueCapabilities";
import type { StorageFacts } from "src/types/StorageFacts";

/**
 * The storage adapter and what it reported once open.
 *
 * @example
 * ```ts
 * const { facts } = jobs.storage;
 * ```
 */
export type StorageReport = {
  kind: string;
  capabilities: QueueCapabilities;
  /** `null` until storage is open. */
  facts: StorageFacts | null;
};
