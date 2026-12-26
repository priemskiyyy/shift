import type { LeaseToken } from "src/types/LeaseToken";
import type { QueueTransaction } from "src/types/QueueTransaction";
import type { StoredJob } from "src/types/StoredJob";
import { checkLease } from "src/utils/internal/protocol/checkLease";

export const checkAuthority = async (
  transaction: QueueTransaction,
  job: StoredJob,
  token: LeaseToken,
  at: number,
): Promise<
  | ReturnType<typeof checkLease>
  | {
      status: "stale";
      reason: "cancelled" | "owner-inactive" | "owner-changed";
    }
> => {
  const checked = checkLease(job, token, at);

  if (checked.status === "stale") {
    return checked;
  }

  const current = checked.job.lifecycle.lease;

  if (checked.job.lifecycle.cancellation !== null) {
    return { status: "stale", reason: "cancelled" };
  }

  if (job.owner === null) {
    return checked;
  }

  const owner = await transaction.owners.read(job.owner);

  if (owner === null || owner.state !== "active") {
    return { status: "stale", reason: "owner-inactive" };
  }

  if (current.owner?.revision !== owner.revision) {
    return { status: "stale", reason: "owner-changed" };
  }

  return checked;
};
