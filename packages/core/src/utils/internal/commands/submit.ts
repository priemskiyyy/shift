import type { QueueTransaction } from "src/types/QueueTransaction";
import type { StoredJob } from "src/types/StoredJob";
import type { SubmitRequest } from "src/types/SubmitRequest";
import { releaseExpiredSlot } from "src/utils/internal/commands/releaseExpiredSlot";
import { advanceCounter } from "src/utils/internal/protocol/advanceCounter";
import { requireNamespace } from "src/utils/internal/protocol/requireNamespace";
import { ShiftError } from "src/utils/ShiftError";

export const submit = async (
  transaction: QueueTransaction,
  request: SubmitRequest,
): Promise<{
  status: "accepted" | "joined" | "recovered";
  job: { id: string };
}> => {
  const { submission } = request;

  const receipt = await transaction.receipts.read(
    submission.scope,
    submission.request.id,
  );

  if (receipt !== null) {
    if (receipt.fingerprint !== submission.fingerprint) {
      throw new ShiftError({
        code: "SUBMISSION_CONFLICT",
        message:
          "This request id was already used for a different enqueue: the input, owner or options changed.",
      });
    }

    return { status: "recovered", job: receipt.job };
  }

  if (request.owner !== null) {
    const owner = await transaction.owners.read(request.owner);

    if (owner === null) {
      throw new ShiftError({
        code: "OWNER_CONFLICT",
        message:
          "This owner generation was never activated. Activate it with jobs.owners.activate() before enqueueing.",
      });
    }

    if (owner.state === "revoked") {
      throw new ShiftError({
        code: "OWNER_REVOKED",
        message:
          "This owner generation is revoked. Activate a new generation before enqueueing.",
      });
    }

    if (owner.state === "paused") {
      throw new ShiftError({
        code: "OWNER_CONFLICT",
        message:
          "This owner generation is paused. Resume it before enqueueing.",
      });
    }
  }

  await releaseExpiredSlot(transaction, request);

  const namespace = await requireNamespace(transaction);
  const dedupe = request.dedupe;

  if (dedupe !== null) {
    const slot = await transaction.slots.read(dedupe.scope, dedupe.key);

    if (slot !== null) {
      if (
        slot.fingerprint !== dedupe.fingerprint ||
        slot.mode !== dedupe.mode
      ) {
        throw new ShiftError({
          code: "DEDUPE_CONFLICT",
          message:
            "This dedupe key already belongs to a pending job with a different input or mode.",
        });
      }

      await transaction.receipts.write({
        ...submission,
        job: slot.job,
        created: request.timing.at,
      });
      await transaction.namespace.write({
        ...namespace,
        revision: advanceCounter(namespace.revision),
      });

      return { status: "joined", job: slot.job };
    }
  }

  if (
    (await transaction.jobs.countPending()) >= namespace.configuration.capacity
  ) {
    throw new ShiftError({
      code: "CAPACITY",
      message: `The queue is at its limits.capacity of ${namespace.configuration.capacity}. Accepted work is never evicted: wait for jobs to settle or raise limits.capacity.`,
    });
  }

  const sequence = advanceCounter(namespace.sequence);

  const eligible =
    request.timing.notBefore ?? request.timing.at + request.timing.delay;

  if (!Number.isSafeInteger(eligible)) {
    throw new ShiftError({
      code: "VALIDATION",
      message: "The delay is too long for a timestamp.",
    });
  }

  if (request.timing.expires !== null && request.timing.expires <= eligible) {
    throw new ShiftError({
      code: "VALIDATION",
      message:
        "timing.expires.at must be after the job becomes eligible. It is an absolute time in epoch milliseconds, such as runtime.now() plus an interval.",
    });
  }

  const job: StoredJob = {
    namespace: namespace.name,
    id: request.job.id,
    task: request.task,
    protocol: 1,
    revision: 1,
    sequence,
    lifecycle: { state: "queued", reason: "new" },
    payload: {
      status: "retained",
      input: request.input,
      checkpoint: { kind: "absent" },
    },
    policy: request.policy,
    owner: request.owner,
    effect: { key: request.effect.key, outcome: "not-started" },
    timestamps: {
      created: request.timing.at,
      updated: request.timing.at,
      eligible,
      expires: request.timing.expires,
      settled: null,
    },
    counts: {
      execution: 0,
      failure: 0,
      interruption: 0,
      yield: 0,
      noProgress: 0,
    },
    checkpoint: { revision: 0, claimed: 0 },
    claim: { fence: 0 },
    progress: null,
    dedupe,
  };

  await transaction.jobs.write(job);
  await transaction.receipts.write({
    ...submission,
    job: request.job,
    created: request.timing.at,
  });

  if (dedupe !== null) {
    await transaction.slots.write({ ...dedupe, job: request.job });
  }

  await transaction.namespace.write({
    ...namespace,
    sequence,
    revision: advanceCounter(namespace.revision),
  });

  return { status: "accepted", job: request.job };
};
