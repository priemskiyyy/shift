import type { QueueOpenRequest } from "src/types/QueueOpenRequest";
import type { QueueTransaction } from "src/types/QueueTransaction";
import { reconcileConfiguration } from "src/utils/internal/protocol/reconcileConfiguration";
import { ShiftError } from "src/utils/ShiftError";

export const openNamespace = async (
  transaction: QueueTransaction,
  request: QueueOpenRequest,
) => {
  const stored = await transaction.namespace.read();

  if (stored === null) {
    await transaction.namespace.write({
      name: request.namespace,
      revision: 0,
      sequence: 0,
      claims: 0,
      configuration: request.configuration,
    });

    return;
  }

  const outcome = reconcileConfiguration(
    stored.configuration,
    request.configuration,
  );

  if (outcome === "conflict") {
    const bound = stored.configuration.requireBinding;

    throw new ShiftError({
      code: "INVALID_CONFIGURATION",
      message: bound
        ? "This namespace requires an installation binding, so new Shift() needs the installation option."
        : "This namespace was created without an installation binding, so new Shift() cannot require one. Use another namespace.",
    });
  }

  if (outcome === "update") {
    await transaction.namespace.write({
      ...stored,
      configuration: {
        ...stored.configuration,
        concurrency: request.configuration.concurrency,
        capacity: request.configuration.capacity,
      },
    });
  }
};
