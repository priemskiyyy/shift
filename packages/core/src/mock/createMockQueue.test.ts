import { expect, test } from "vitest";

import { createMockQueue } from "src/mock/createMockQueue";
import { createSubmission } from "src/testing/createSubmission";
import { testQueueAdapter } from "src/testing/testQueueAdapter";

testQueueAdapter({
  test,
  create: async () => {
    const queue = createMockQueue();

    const request = {
      namespace: "test",
      configuration: {
        concurrency: 2,
        capacity: 100,
        installation: null,
        requireBinding: false,
      },
    };

    const first = await queue.open(request);
    const second = await queue.open(request);

    return {
      first,
      second,
      dispose: async () => {
        await first.close();
        await second.close();
      },
    };
  },
  isolated: async () => {
    const queue = createMockQueue();

    const configuration = {
      concurrency: 2,
      capacity: 100,
      installation: null,
      requireBinding: false,
    };

    const first = await queue.open({ namespace: "test", configuration });
    const other = await queue.open({ namespace: "other", configuration });

    return {
      first,
      other,
      dispose: async () => {
        await first.close();
        await other.close();
      },
    };
  },
});

test("opening a namespace while a commit is in flight never loses the new limits", async () => {
  const configuration = (concurrency: number, capacity: number) => ({
    namespace: "race",
    configuration: {
      concurrency,
      capacity,
      installation: null,
      requireBinding: false,
    },
  });

  // Where the open lands relative to the commit depends on microtask hops.
  for (let hops = 0; hops <= 6; hops += 1) {
    const queue = createMockQueue();
    const first = await queue.open(configuration(2, 100));
    const committing = first.submit(createSubmission(`job-${hops}`));

    for (let hop = 0; hop < hops; hop += 1) {
      await Promise.resolve();
    }

    const second = await queue.open(configuration(4, 200));

    await committing;
    expect((await second.readNamespace()).configuration).toMatchObject({
      concurrency: 4,
      capacity: 200,
    });
    await first.close();
    await second.close();
  }
});
