import { differs, oracleProperty, pass } from "@tanstack/oracles";
import fc from "fast-check";

import type { Act } from "src/laws/Act.fixture";
import { anyAct } from "src/laws/anyAct.fixture";
import { STORES } from "src/laws/stores.fixture";
import { createOrder, STORIES } from "src/laws/stories.fixture";
import { World } from "src/laws/World.fixture";

/*
 * The simple truth is a table of jobs in memory, in JobTable.fixture.ts. After every act the storage has to
 * say the same as the table, in memory and in a real SQLite file under both journals.
 *
 *   enqueue, die, a minute, run         // -> it waits again, and one stall is counted
 *   enqueue, unheard                    // -> `unknown`, and the same request finds it
 *
 * Not here: two things at once (packages/core/src/laws), and a process that is killed (sqlite.process.test.ts).
 */
const STATEMENT =
  "After every act the storage says the same as a table of jobs: what was accepted is there, a job has one owner at a time, a late one cannot save, a checkpoint never goes back, `unknown` is told when nobody knows, and nothing runs while the host does not allow it.";

const LENGTH = 40;

const STATES = {
  "a crash loop is quarantined": "quarantined NO_PROGRESS",
  "a person who signed out": "cancelled owner-revoked",
  "a process that came back in time": "woke in time",
  "a process that came back too late": "woke too late",
  "a start deadline passed": "expired null",
  "a process that slept and gave its job back": "gave back late",
  "the queue was full": "CAPACITY",
};

/** Fewer where each act is a real write to a disk. */
const RUNS = { memory: 400, wal: 15, delete: 15 };

for (const [name, runs] of Object.entries(RUNS)) {
  const store = Object.entries(STORES).find(([other]) => other === name)?.[1];

  if (store === undefined) {
    throw new Error(`No store is called ${name}.`);
  }

  oracleProperty<Act[], string[], Act[]>({
    id: `shift/table-${name}`,
    law: {
      statement: STATEMENT,
      authority:
        "docs/tasks.md, docs/storage.md, docs/ownership.md, docs/lifecycle.md",
      limits: "One thing at a time, and limits.concurrency is 1.",
    },
    owns: [
      "src/utils/createTransaction.ts",
      "src/utils/SqliteConnection.ts",
      "src/utils/getJobSelect.ts",
    ],
    histories: {
      arbitrary: fc.array(anyAct, { maxLength: LENGTH, size: "max" }),
      runs,
      fixedSeeds: [20_261_226],
      states: Object.values(STATES),
      constructed: [
        {
          name: "a job crashes the application at each start",
          enters: [STATES["a crash loop is quarantined"]],
          build: () => STORIES["a job crashes the application at each start"],
        },
        {
          name: "a person signs out during an effect",
          enters: [
            STATES["a person who signed out"],
            STATES["a process that came back in time"],
          ],
          build: () => STORIES["a person signs out during an effect"],
        },
        {
          name: "a process wakes after its job was done by another",
          enters: [STATES["a process that came back too late"]],
          build: () =>
            STORIES["a process wakes after its job was done by another"],
        },
        {
          name: "an application is dead longer than a start deadline",
          enters: [STATES["a start deadline passed"]],
          build: () =>
            STORIES["an application is dead longer than a start deadline"],
        },
        {
          name: "a phone sleeps longer than a lease in each run",
          enters: [STATES["a process that slept and gave its job back"]],
          build: () =>
            STORIES[
              "a phone sleeps longer than a lease in each run, and the job is never blamed"
            ],
        },
        {
          name: "six jobs for five places",
          enters: [STATES["the queue was full"]],
          build: () =>
            Array.from({ length: 6 }, (): Act => ({
              act: "enqueue",
              order: createOrder(),
            })),
        },
      ],
    },
    resolve: (acts) => acts,
    model: () => [],
    reached: (_acts, trace) =>
      trace.flatMap(({ checkpoint, value }) => {
        if (checkpoint !== "reached" || !Array.isArray(value)) {
          return [];
        }

        return Object.values(STATES).filter((state) => value.includes(state));
      }),
    driver: async (acts, observe) => {
      const world = new World(store);

      await world.play(acts);
      await world.close();
      observe(
        "problems",
        world.problems.map(({ law, said }) => `${law}: ${said}`),
      );
      observe("reached", [...world.reached]);
    },
    check: (_acts, trace) =>
      differs(
        "problems",
        STATEMENT,
        trace.find(({ checkpoint }) => checkpoint === "problems")?.value ??
          "nothing",
        [],
      ) ?? pass,
    calibrations: [
      {
        name: "a job is not what the table says",
        law: STATEMENT,
        history: { constructed: "a person signs out during an effect" },
        corrupt: (trace) =>
          trace.map((observation) => {
            if (observation.checkpoint !== "problems") {
              return observation;
            }

            return { ...observation, value: ["a job is gone"] };
          }),
      },
    ],
  });
}
