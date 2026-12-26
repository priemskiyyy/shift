import type { OwnerDescriptor } from "src/types/OwnerDescriptor";
import type { QueueTransaction } from "src/types/QueueTransaction";
import type { StoredOwner } from "src/types/StoredOwner";
import { advanceCounter } from "src/utils/internal/protocol/advanceCounter";
import { requireNamespace } from "src/utils/internal/protocol/requireNamespace";
import { ShiftError } from "src/utils/ShiftError";

export const changeOwner = async (
  transaction: QueueTransaction,
  request: {
    owner: OwnerDescriptor;
    action: "activate" | "pause" | "resume" | "revoke";
    at: number;
  },
): Promise<StoredOwner> => {
  const existing = await transaction.owners.read(request.owner);

  if (existing?.state === "revoked") {
    if (request.action === "revoke") {
      return existing;
    }

    throw new ShiftError({
      code: "OWNER_REVOKED",
      message: "A revoked owner generation cannot become active again.",
    });
  }

  if (request.action !== "activate" && existing === null) {
    throw new ShiftError({
      code: "OWNER_CONFLICT",
      message: "The owner generation does not exist.",
    });
  }

  const current = await transaction.owners.current(request.owner.key);

  if (
    current !== null &&
    current.descriptor.generation !== request.owner.generation
  ) {
    throw new ShiftError({
      code: "OWNER_CONFLICT",
      message:
        "Revoke the current owner generation before activating a replacement.",
    });
  }

  if (request.action === "activate" && existing !== null) {
    if (existing.state !== "active") {
      throw new ShiftError({
        code: "OWNER_CONFLICT",
        message:
          "This owner generation is paused. Resume it with owner.resume() instead of activating it again.",
      });
    }

    return existing;
  }

  const states = {
    activate: "active",
    pause: "paused",
    resume: "active",
    revoke: "revoked",
  } satisfies Record<typeof request.action, StoredOwner["state"]>;

  const state = states[request.action];

  if (existing?.state === state) {
    return existing;
  }

  const next: StoredOwner = {
    descriptor: request.owner,
    state,
    revision: advanceCounter(existing?.revision ?? 0),
    timestamps: {
      created: existing?.timestamps.created ?? request.at,
      updated: request.at,
    },
  };

  const namespace = await requireNamespace(transaction);

  await transaction.owners.write(next);
  await transaction.namespace.write({
    ...namespace,
    revision: advanceCounter(namespace.revision),
  });

  return next;
};
