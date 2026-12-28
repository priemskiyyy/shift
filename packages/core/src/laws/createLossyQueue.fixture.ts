import type { MockQueueState } from "src/mock/types/MockQueueState";
import type { QueueAdapter } from "src/types/QueueAdapter";
import type { QueueTransaction } from "src/types/QueueTransaction";
import { MOCK_QUEUE_CAPABILITIES } from "src/mock/utils/constants/mockQueueCapabilities";
import { createMockTransaction } from "src/mock/utils/createMockTransaction";
import { SerialQueue } from "src/utils/common/SerialQueue";
import { QueueSession } from "src/utils/QueueSession";
import { ShiftError } from "src/utils/ShiftError";

/** One storage for one namespace, where a commit can happen without anybody hearing of it. */
export const createLossyQueue = () => {
  const commands = new SerialQueue();
  let isLosing = false;

  let state: MockQueueState = {
    namespace: null,
    jobs: new Map(),
    owners: new Map(),
    receipts: new Map(),
    slots: new Map(),
    scheduler: { enabled: false, adapter: "none", revision: 0, signature: "" },
    control: null,
  };

  const queue: QueueAdapter = {
    kind: "memory",
    capabilities: MOCK_QUEUE_CAPABILITIES,
    open: (request) =>
      QueueSession.open(
        {
          facts: Object.freeze({ kind: "memory" }),
          read: <TValue>(
            operation: (transaction: QueueTransaction) => Promise<TValue>,
          ) => commands.run(() => operation(createMockTransaction(state))),
          transaction: <TValue>(
            operation: (transaction: QueueTransaction) => Promise<TValue>,
          ) =>
            commands.run(async () => {
              const draft: MockQueueState = {
                ...state,
                jobs: new Map(state.jobs),
                owners: new Map(state.owners),
                receipts: new Map(state.receipts),
                slots: new Map(state.slots),
              };

              const result = await operation(createMockTransaction(draft));

              state = draft;

              if (isLosing) {
                isLosing = false;

                throw new ShiftError({
                  code: "SUBMISSION_UNKNOWN",
                  message: "The answer to the commit was lost.",
                });
              }

              return result;
            }),
          close: () => commands.settled(),
        },
        request,
      ),
  };

  return {
    queue,
    /** The next commit happens, and its answer is lost. */
    loseNext: () => {
      isLosing = true;
    },
    keepNext: () => {
      isLosing = false;
    },
  };
};
