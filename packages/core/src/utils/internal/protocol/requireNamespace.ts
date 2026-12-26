import type { QueueTransaction } from "src/types/QueueTransaction";
import { ShiftError } from "src/utils/ShiftError";

/** The namespace record of an opened queue; opening creates it, so a missing record is a violated protocol. */
export const requireNamespace = async (transaction: QueueTransaction) => {
  const namespace = await transaction.namespace.read();

  if (namespace === null) {
    throw new ShiftError({
      code: "PROTOCOL",
      message: "The queue namespace disappeared.",
    });
  }

  return namespace;
};
