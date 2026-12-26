import type { QueueTransaction } from "src/types/QueueTransaction";
import type { StorageFacts } from "src/types/StorageFacts";

/**
 * A database transaction executes once with exclusive write admission and
 * rollback on failure.
 *
 * @example
 * ```ts
 * const database: QueueDatabase = {
 *   facts: { journal: "wal" },
 *   transaction: (operation) => run(operation),
 *   read: (operation) => run(operation),
 *   close: async () => {},
 * };
 * ```
 */
export type QueueDatabase = {
  /** Frozen once the database is open. */
  facts: StorageFacts;
  /** Runs the operation in one write transaction: it commits when the operation resolves and rolls back when it rejects. */
  transaction: <TValue>(
    operation: (transaction: QueueTransaction) => Promise<TValue>,
  ) => Promise<TValue>;
  /** Runs the operation against a consistent snapshot, without writing. */
  read: <TValue>(
    operation: (transaction: QueueTransaction) => Promise<TValue>,
  ) => Promise<TValue>;
  /** Closes what the adapter opened. */
  close: () => Promise<void>;
};
