import type { QueueTransaction } from "src/types/QueueTransaction";
import type { StoredNamespace } from "src/types/StoredNamespace";

/** Serves the namespace record from memory inside one transaction and writes it once, just before the commit; the write lock keeps other writers out meanwhile. */
export const cacheNamespace = (transaction: QueueTransaction) => {
  let record: StoredNamespace | null | undefined;
  let dirty = false;

  // Named stores rather than a spread, so a store that keeps its methods on a prototype still works.
  const cached: QueueTransaction = {
    namespace: {
      read: async () => {
        if (record === undefined) {
          record = await transaction.namespace.read();
        }

        return record;
      },
      write: async (value) => {
        record = value;
        dirty = true;
      },
    },
    jobs: transaction.jobs,
    owners: transaction.owners,
    receipts: transaction.receipts,
    slots: transaction.slots,
    scheduler: transaction.scheduler,
    control: transaction.control,
  };

  return {
    transaction: cached,
    /** Writes the record if the command changed it, and returns its revision, or `null` if the command never touched it. */
    commit: async () => {
      if (record === undefined || record === null) {
        return null;
      }

      if (dirty) {
        await transaction.namespace.write(record);
      }

      return record.revision;
    },
  };
};
