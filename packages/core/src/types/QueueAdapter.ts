import type { QueueCapabilities } from "src/types/QueueCapabilities";
import type { QueueOpenRequest } from "src/types/QueueOpenRequest";
import type { QueueSession } from "src/utils/QueueSession";

/**
 * A cold queue factory.
 *
 * @example
 * ```ts
 * new Shift({ queue: createMockQueue(), runtime, tasks, namespace });
 * ```
 */
export type QueueAdapter = {
  /** Names the storage in `jobs.storage`, such as `memory` or `expo-sqlite`. */
  kind: string;
  /** What the storage guarantees, reported in `jobs.storage` and by `explain()`. */
  capabilities: QueueCapabilities;
  /** Opens the namespace and resolves with its session. An adapter ends it with `QueueSession.open`. */
  open: (request: QueueOpenRequest) => Promise<QueueSession>;
};
