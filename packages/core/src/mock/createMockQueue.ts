import type { MockQueueState } from "src/mock/types/MockQueueState";
import type { DedupeSlot } from "src/types/DedupeSlot";
import type { QueueAdapter } from "src/types/QueueAdapter";
import type { QueueTransaction } from "src/types/QueueTransaction";
import type { StoredJob } from "src/types/StoredJob";
import type { StoredOwner } from "src/types/StoredOwner";
import type { SubmissionReceipt } from "src/types/SubmissionReceipt";
import { MOCK_QUEUE_CAPABILITIES } from "src/mock/utils/constants/mockQueueCapabilities";
import { createMockTransaction } from "src/mock/utils/createMockTransaction";
import { SerialQueue } from "src/utils/common/SerialQueue";
import { QueueSession } from "src/utils/QueueSession";

const createState = (): MockQueueState => ({
  namespace: null,
  jobs: new Map<string, StoredJob>(),
  owners: new Map<string, StoredOwner>(),
  receipts: new Map<string, SubmissionReceipt>(),
  slots: new Map<string, DedupeSlot>(),
  scheduler: { enabled: false, adapter: "none", revision: 0, signature: "" },
  control: null,
});

/**
 * Ephemeral, atomic in-memory storage shared by sessions from this factory, for
 * tests and demos.
 *
 * @example
 * ```ts
 * const queue = createMockQueue();
 * ```
 */
export const createMockQueue = (): QueueAdapter => {
  const namespaces = new Map<
    string,
    { state: MockQueueState; commands: SerialQueue }
  >();

  return {
    kind: "memory",
    capabilities: MOCK_QUEUE_CAPABILITIES,
    open: async (request) => {
      const shared = namespaces.get(request.namespace) ?? {
        state: createState(),
        commands: new SerialQueue(),
      };

      namespaces.set(request.namespace, shared);

      return QueueSession.open(
        {
          facts: Object.freeze({ kind: "memory" }),
          read: <TValue>(
            operation: (transaction: QueueTransaction) => Promise<TValue>,
          ) =>
            shared.commands.run(() =>
              operation(createMockTransaction(shared.state)),
            ),
          transaction: <TValue>(
            operation: (transaction: QueueTransaction) => Promise<TValue>,
          ) =>
            shared.commands.run(async () => {
              const previous = shared.state;

              const draft: MockQueueState = {
                ...previous,
                jobs: new Map(previous.jobs),
                owners: new Map(previous.owners),
                receipts: new Map(previous.receipts),
                slots: new Map(previous.slots),
              };

              const result = await operation(createMockTransaction(draft));

              shared.state = draft;

              return result;
            }),
          close: () => shared.commands.settled(),
        },
        request,
      );
    },
  };
};
