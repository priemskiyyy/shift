import type { ClaimRequest } from "src/types/ClaimRequest";
import type { ClaimedJob } from "src/types/internal/ClaimedJob";
import type { LeaseToken } from "src/types/LeaseToken";
import type { MutationResult } from "src/types/MutationResult";
import type { QueueTransaction } from "src/types/QueueTransaction";
import { advanceCounter } from "src/utils/internal/protocol/advanceCounter";
import { isFairnessClaim } from "src/utils/internal/protocol/isFairnessClaim";
import { persistJob } from "src/utils/internal/protocol/persistJob";
import { requireNamespace } from "src/utils/internal/protocol/requireNamespace";

export const claim = async (
  transaction: QueueTransaction,
  request: ClaimRequest,
): Promise<MutationResult<ClaimedJob>> => {
  const job = await transaction.jobs.read(request.job.id);

  if (job === null || job.revision !== request.job.revision) {
    return { status: "stale", reason: "revision" };
  }

  if (
    job.task.id !== request.task.id ||
    job.task.version !== request.task.version
  ) {
    return { status: "blocked", reason: "compatibility" };
  }

  if (job.lifecycle.state !== "queued" && job.lifecycle.state !== "blocked") {
    return { status: "blocked", reason: "state" };
  }

  if (job.payload.status !== "retained") {
    return { status: "blocked", reason: "payload" };
  }

  if (job.timestamps.eligible > request.at) {
    return { status: "blocked", reason: "delayed" };
  }

  if (job.timestamps.expires !== null && job.timestamps.expires <= request.at) {
    await persistJob(
      transaction,
      { ...job, lifecycle: { state: "expired" } },
      request.at,
    );

    return { status: "blocked", reason: "expired" };
  }

  const namespace = await requireNamespace(transaction);

  if (isFairnessClaim(namespace.claims) && request.order === "priority") {
    return { status: "blocked", reason: "fairness-refresh" };
  }

  if (request.scheduler !== undefined) {
    const intent = await transaction.scheduler.read();

    if (
      !intent.enabled ||
      intent.adapter !== request.scheduler.adapter ||
      intent.revision !== request.scheduler.revision
    ) {
      return { status: "blocked", reason: "scheduling-disabled" };
    }
  }

  if (
    namespace.configuration.requireBinding &&
    (namespace.configuration.installation === null ||
      namespace.configuration.installation !== request.installation?.identity)
  ) {
    return { status: "blocked", reason: "installation-unverified" };
  }

  let ownerRevision: number | null = null;

  if (job.owner !== null) {
    const owner = await transaction.owners.read(job.owner);

    if (owner === null || owner.state === "revoked") {
      await persistJob(
        transaction,
        { ...job, lifecycle: { state: "cancelled", reason: "owner-revoked" } },
        request.at,
      );

      return { status: "blocked", reason: "owner-revoked" };
    }

    if (owner.state !== "active") {
      return { status: "blocked", reason: "owner-inactive" };
    }

    ownerRevision = owner.revision;
  }

  if (
    (await transaction.jobs.countLeases(request.at)) >=
    namespace.configuration.concurrency
  ) {
    return { status: "blocked", reason: "namespace-concurrency" };
  }

  const fence = advanceCounter(job.claim.fence);

  const lease: LeaseToken = {
    namespace: job.namespace,
    job: { id: job.id },
    runner: request.runner,
    execution: request.execution,
    fence,
    expires: advanceCounter(request.at, request.duration),
    owner: ownerRevision === null ? null : { revision: ownerRevision },
  };

  if (job.dedupe?.mode === "join-pending") {
    const slot = await transaction.slots.read(job.dedupe.scope, job.dedupe.key);

    if (slot?.job.id === job.id) {
      await transaction.slots.remove(slot.scope, slot.key);
    }
  }

  await transaction.namespace.write({
    ...namespace,
    claims: advanceCounter(namespace.claims),
  });

  const next = await persistJob(
    transaction,
    {
      ...job,
      payload: job.payload,
      claim: { fence },
      checkpoint: { ...job.checkpoint, claimed: job.checkpoint.revision },
      lifecycle: {
        state: "running",
        phase: "preparing",
        lease,
        cancellation: null,
      },
    },
    request.at,
  );

  return { status: "applied", job: next };
};
