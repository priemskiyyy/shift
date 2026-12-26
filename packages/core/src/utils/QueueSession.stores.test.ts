import { expect, test } from "vitest";

import type { MockQueueState } from "src/mock/types/MockQueueState";
import type { QueueDatabase } from "src/types/QueueDatabase";
import type { QueueTransaction } from "src/types/QueueTransaction";
import { createMockTransaction } from "src/mock/utils/createMockTransaction";
import { createSubmission } from "src/testing/createSubmission";
import { QueueSession } from "src/utils/QueueSession";

// An object that holds no methods of its own: every one is found on its prototype, as in a class-based store.
const onPrototype = <TStore extends object>(store: TStore): TStore =>
  Object.create(store);

const state: MockQueueState = {
  namespace: null,
  jobs: new Map(),
  owners: new Map(),
  receipts: new Map(),
  slots: new Map(),
  scheduler: { enabled: false, adapter: "none", revision: 0, signature: "" },
  control: null,
};

const database: QueueDatabase = {
  facts: Object.freeze({ kind: "prototype-stores" }),
  read: (operation) => operation(createMockTransaction(state)),
  transaction: (operation) => {
    const inner = createMockTransaction(state);

    const stores: QueueTransaction = {
      namespace: onPrototype(inner.namespace),
      jobs: onPrototype(inner.jobs),
      owners: onPrototype(inner.owners),
      receipts: onPrototype(inner.receipts),
      slots: onPrototype(inner.slots),
      scheduler: onPrototype(inner.scheduler),
      control: onPrototype(inner.control),
    };

    return operation(stores);
  },
  close: async () => {},
};

test("stores that keep their methods on a prototype work under the transaction wrappers", async () => {
  const session = await QueueSession.open(database, {
    namespace: "prototype",
    configuration: {
      concurrency: 1,
      capacity: 10,
      installation: null,
      requireBinding: false,
    },
  });

  const changes: string[][] = [];

  session.observe((change) => {
    changes.push(change.kind === "records" ? change.jobs : []);
  });

  expect(await session.submit(createSubmission("one"))).toMatchObject({
    status: "accepted",
  });
  expect(await session.readJob("one")).toMatchObject({ id: "one" });
  expect(changes).toEqual([["one"]]);
  await session.close();
});
