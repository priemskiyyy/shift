import type { ControlLease } from "src/types/ControlLease";
import type { QueueTransaction } from "src/types/QueueTransaction";

export const releaseControlLease = async (
  transaction: QueueTransaction,
  lease: ControlLease,
) => {
  const current = await transaction.control.read();

  if (current?.holder === lease.holder && current.fence === lease.fence) {
    await transaction.control.write({ ...current, expires: 0 });
  }
};
