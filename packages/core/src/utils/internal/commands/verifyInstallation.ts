import type { QueueTransaction } from "src/types/QueueTransaction";
import { advanceCounter } from "src/utils/internal/protocol/advanceCounter";
import { requireNamespace } from "src/utils/internal/protocol/requireNamespace";
import { ShiftError } from "src/utils/ShiftError";

export const verifyInstallation = async (
  transaction: QueueTransaction,
  identity: string,
) => {
  const namespace = await requireNamespace(transaction);
  const previous = namespace.configuration.installation;

  if (previous !== null && previous !== identity) {
    throw new ShiftError({
      code: "INVALID_CONFIGURATION",
      message:
        "This queue is bound to a different installation, so its jobs stay blocked. Decide in your app how to export, cancel or migrate the restored work.",
    });
  }

  if (previous === identity) {
    return;
  }

  await transaction.namespace.write({
    ...namespace,
    revision: advanceCounter(namespace.revision),
    configuration: { ...namespace.configuration, installation: identity },
  });
};
