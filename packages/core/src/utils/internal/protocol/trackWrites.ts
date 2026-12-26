import type { QueueChange } from "src/types/QueueChange";
import type { QueueTransaction } from "src/types/QueueTransaction";
import { getOwnerId } from "src/utils/internal/protocol/getOwnerId";

/** Records which jobs and owners a transaction writes, so observers can be told exactly what changed. */
export const trackWrites = (transaction: QueueTransaction) => {
  const jobs = new Set<string>();
  const owners = new Set<string>();

  // Named methods rather than a spread, so a store that keeps its methods on a prototype still works.
  const tracked: QueueTransaction = {
    namespace: transaction.namespace,
    jobs: {
      read: (id) => transaction.jobs.read(id),
      write: async (job) => {
        await transaction.jobs.write(job);
        jobs.add(job.id);
      },
      query: (query) => transaction.jobs.query(query),
      candidates: (query) => transaction.jobs.candidates(query),
      countLeases: (at) => transaction.jobs.countLeases(at),
      countPending: () => transaction.jobs.countPending(),
    },
    owners: {
      read: (owner) => transaction.owners.read(owner),
      current: (key) => transaction.owners.current(key),
      write: async (owner) => {
        await transaction.owners.write(owner);
        owners.add(getOwnerId(owner.descriptor));
      },
    },
    receipts: transaction.receipts,
    slots: transaction.slots,
    scheduler: transaction.scheduler,
    control: transaction.control,
  };

  return {
    transaction: tracked,
    changes: (): QueueChange => {
      const change: QueueChange = {
        kind: "records",
        jobs: [...jobs],
        owners: [...owners],
      };

      Object.freeze(change.jobs);
      Object.freeze(change.owners);

      return Object.freeze(change);
    },
  };
};
