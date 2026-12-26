import type { ControlLease } from "src/types/ControlLease";
import type { ControlLeaseRequest } from "src/types/internal/ControlLeaseRequest";
import type { QueueTransaction } from "src/types/QueueTransaction";
import { advanceCounter } from "src/utils/internal/protocol/advanceCounter";

export const acquireControlLease = async (
  transaction: QueueTransaction,
  request: ControlLeaseRequest,
): Promise<ControlLease | null> => {
  const previous = await transaction.control.read();

  if (previous !== null && previous.expires > request.at) {
    return null;
  }

  const next = {
    holder: request.holder,
    fence: advanceCounter(previous?.fence ?? 0),
    expires: advanceCounter(request.at, request.duration),
  };

  await transaction.control.write(next);

  return next;
};
