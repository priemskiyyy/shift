import type { QueueTransaction } from "src/types/QueueTransaction";
import { LEASE_DURATION } from "src/utils/constants/defaults";
import { advanceCounter } from "src/utils/internal/protocol/advanceCounter";
import { interruptJob } from "src/utils/internal/protocol/interruptJob";
import { persistJob } from "src/utils/internal/protocol/persistJob";

export const recover = async (
  transaction: QueueTransaction,
  at: number,
  limit: number,
): Promise<number> => {
  const candidates = await transaction.jobs.query({
    states: ["running"],
    order: "oldest",
    limit,
  });

  let recovered = 0;

  for (const job of candidates) {
    if (job.lifecycle.state !== "running") {
      continue;
    }

    const owner =
      job.owner === null ? null : await transaction.owners.read(job.owner);

    const ownerRevoked =
      job.owner !== null && (owner === null || owner.state === "revoked");

    if (ownerRevoked || job.lifecycle.cancellation !== null) {
      await persistJob(
        transaction,
        {
          ...job,
          lifecycle: {
            state: "cancelled",
            reason: job.lifecycle.cancellation?.reason ?? "owner-revoked",
          },
        },
        at,
      );
      recovered += 1;

      continue;
    }

    if (
      owner !== null &&
      (owner.state !== "active" ||
        owner.revision !== job.lifecycle.lease.owner?.revision)
    ) {
      await persistJob(
        transaction,
        interruptJob(job, { stalled: false, at }),
        at,
      );
      recovered += 1;

      continue;
    }

    const { lease } = job.lifecycle;
    const longest = advanceCounter(at, LEASE_DURATION);

    // No lease is longer than this, so the clock was set back since. A living process renews in time, and a dead one holds the job for one lease instead of until that day comes.
    if (lease.expires > longest) {
      await persistJob(
        transaction,
        {
          ...job,
          lifecycle: {
            ...job.lifecycle,
            lease: { ...lease, expires: longest },
          },
        },
        at,
      );

      continue;
    }

    if (lease.expires > at) {
      continue;
    }

    await persistJob(transaction, interruptJob(job, { stalled: true, at }), at);
    recovered += 1;
  }

  return recovered;
};
