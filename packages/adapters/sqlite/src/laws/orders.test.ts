import { expect, test } from "vitest";

import type { Act } from "src/laws/Act.fixture";
import { createOrder, STORIES } from "src/laws/stories.fixture";
import { STORES } from "src/laws/stores.fixture";
import { World } from "src/laws/World.fixture";

/*
 * Every short order of what can happen to one job, without luck. `pnpm attack` plays them one act longer,
 * which takes about twenty times as long.
 */
const DEPTH = Number.parseInt(process.env["SHIFT_TABLE_DEPTH"] ?? "2", 10);

/** The orders of the night take minutes. */
const PATIENCE = { timeout: 1_800_000 };

const ACTS: Act[] = [
  { act: "enqueue", order: createOrder({ dedupe: "join-active" }) },
  { act: "enqueue", order: createOrder({ dedupe: "join-pending" }) },
  {
    act: "enqueue-unheard",
    order: createOrder({ person: "ada", request: "one" }),
  },
  { act: "run" },
  { act: "run-in-background" },
  { act: "pass", milliseconds: 1000 },
  { act: "pass", milliseconds: 60_000 },
  { act: "jump", milliseconds: -3_600_000 },
  { act: "cancel", job: 0 },
  { act: "activate", person: "ada" },
  { act: "pause", person: "ada" },
  { act: "resume", person: "ada" },
  { act: "revoke", person: "ada" },
  { act: "restart" },
  { act: "die", job: 0, saves: false },
  { act: "die", job: 0, saves: true },
  { act: "wake" },
  { act: "give-back" },
];

const ada = { act: "activate", person: "ada" } satisfies Act;

/** Where the short orders begin, because two acts alone hardly get to a job that runs. */
const BEGINNINGS: Record<string, Act[]> = {
  "a job waits": [
    { act: "enqueue", order: createOrder({ dedupe: "join-active" }) },
  ],
  "a job of ada waits": [
    ada,
    {
      act: "enqueue",
      order: createOrder({ person: "ada", request: "one", steps: ["fail"] }),
    },
  ],
  "a job of ada is with a dead process": [
    ada,
    { act: "enqueue", order: createOrder({ person: "ada" }) },
    { act: "die", job: 0, saves: false },
  ],
  "a job of ada is with a dead process whose lease has ended": [
    ada,
    { act: "enqueue", order: createOrder({ person: "ada", expires: 30_000 }) },
    { act: "die", job: 0, saves: true },
    { act: "pass", milliseconds: 60_000 },
  ],
};

const listOrders = (depth: number): Act[][] => {
  if (depth === 0) {
    return [[]];
  }

  return listOrders(depth - 1).flatMap((order) =>
    ACTS.map((act) => [...order, act]),
  );
};

const expectTable = async (store: keyof typeof STORES, acts: Act[]) => {
  const world = new World(STORES[store]);

  await world.play(acts);
  await world.close();

  if (world.problems.length > 0) {
    expect.fail(
      `${world.problems[0]?.law}: ${world.problems[0]?.said}\n${JSON.stringify(acts)}`,
    );
  }
};

test.each(Object.entries(BEGINNINGS))(
  "every order after %s says what the table says",
  PATIENCE,
  async (_name, beginning) => {
    // A pass at the end shows what the acts before it have left.
    const end: Act[] = [{ act: "pass", milliseconds: 60_000 }, { act: "run" }];

    for (const order of listOrders(DEPTH)) {
      await expectTable("memory", [...beginning, ...order, ...end]);
    }
  },
);

test.each(
  Object.entries(STORIES).flatMap(([name, acts]) => [
    { name, acts, store: "memory" } satisfies object,
    { name, acts, store: "wal" } satisfies object,
    { name, acts, store: "delete" } satisfies object,
  ]),
)("$name ($store)", async ({ acts, store }) => {
  if (store !== "memory" && store !== "wal" && store !== "delete") {
    expect.fail(`No store is called ${store}.`);
  }

  await expectTable(store, acts);
});
