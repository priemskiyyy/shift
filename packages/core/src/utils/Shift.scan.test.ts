import { expect, test } from "vitest";

import type { NetworkProvider } from "src/types/NetworkProvider";
import { accepted } from "src/mock/accepted";
import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { SCAN_LIMIT } from "src/utils/constants/defaults";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

const offline: NetworkProvider = {
  read: async () => ({ online: false, unmetered: false }),
  subscribe: () => () => {},
};

test("a job behind more waiting jobs than one pass reads still runs", async () => {
  const runtime = createMockRuntime();
  const ran: string[] = [];

  const jobs = createShift({
    namespace: "behind-waiting-jobs",
    runtime,
    queue: createMockQueue(),
    network: offline,
    tasks: {
      gated: task({ constraints: { network: "online" }, run: () => {} }),
      free: task({
        run: () => {
          ran.push("free");
        },
      }),
    },
  });

  for (let index = 0; index < SCAN_LIMIT * 2 + 10; index += 1) {
    accepted(await jobs.task("gated").enqueue());
  }

  accepted(await jobs.task("free").enqueue());

  await jobs.run();
  await jobs.run();
  expect(ran).toEqual([]);

  for (let pass = 0; pass < 3; pass += 1) {
    await jobs.run();
  }

  expect(ran).toEqual(["free"]);
  await jobs.dispose();
});

test("the backlog of a paused owner takes nothing of a pass from the others", async () => {
  const ran: string[] = [];

  const jobs = createShift({
    namespace: "paused-backlog",
    runtime: createMockRuntime(),
    queue: createMockQueue(),
    tasks: {
      held: task({ owned: true, run: () => {} }),
      free: task({
        run: () => {
          ran.push("free");
        },
      }),
    },
  });

  const owner = await jobs.owners.activate({
    key: ["account", "ada"],
    generation: "one",
  });

  for (let index = 0; index < SCAN_LIMIT + 10; index += 1) {
    accepted(await jobs.task("held").enqueue({ owner }));
  }

  accepted(await jobs.task("free").enqueue());
  await owner.pause();
  await jobs.run();

  expect(ran).toEqual(["free"]);
  await jobs.dispose();
});

test("every pass still looks at the best jobs first", async () => {
  const runtime = createMockRuntime();
  const ran: string[] = [];

  const jobs = createShift({
    namespace: "best-jobs-first",
    runtime,
    queue: createMockQueue(),
    network: offline,
    tasks: {
      gated: task({ constraints: { network: "online" }, run: () => {} }),
      urgent: task({
        run: () => {
          ran.push("urgent");
        },
      }),
    },
  });

  for (let index = 0; index < SCAN_LIMIT * 3; index += 1) {
    accepted(await jobs.task("gated").enqueue());
  }

  await jobs.run();
  accepted(await jobs.task("urgent").enqueue({ priority: 5 }));
  await jobs.run();

  expect(ran).toEqual(["urgent"]);
  await jobs.dispose();
});

test("the turn of the oldest job reaches a job behind more waiting jobs than one pass reads", async () => {
  const runtime = createMockRuntime();
  let ran = 0;

  const jobs = createShift({
    namespace: "oldest-turn",
    runtime,
    queue: createMockQueue(),
    network: offline,
    tasks: {
      gated: task({ constraints: { network: "online" }, run: () => {} }),
      free: task({
        run: () => {
          ran += 1;
        },
      }),
    },
  });

  for (let index = 0; index < SCAN_LIMIT + 10; index += 1) {
    accepted(await jobs.task("gated").enqueue());
  }

  for (let index = 0; index < 20; index += 1) {
    accepted(await jobs.task("free").enqueue({ priority: 5 }));
  }

  for (let pass = 0; pass < 12; pass += 1) {
    await jobs.run();
  }

  expect(ran).toBe(20);
  await jobs.dispose();
});
