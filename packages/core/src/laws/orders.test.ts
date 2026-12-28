import { expect, test } from "vitest";

import type { RaceAct } from "src/laws/Race.fixture";
import { Race } from "src/laws/Race.fixture";
import { RACE_ACTS } from "src/laws/raceActs.fixture";

/*
 * What comes in between, without luck: every act after each of these beginnings, and each time everything
 * comes to its end afterwards. `pnpm attack` plays every two acts, and races.tear.ts long random stories.
 */
const DEPTH = Number.parseInt(process.env["SHIFT_DEPTH"] ?? "1", 10);

/** The orders of the night take minutes. */
const PATIENCE = { timeout: 1_800_000 };

const ada: RaceAct[] = [
  { op: "sign in", via: "first" },
  { op: "enqueue", owned: true, via: "second" },
];

const BEGINNINGS: Record<string, RaceAct[]> = {
  "a handler works": [
    { op: "start", which: "first" },
    { op: "enqueue", owned: false, via: "first" },
  ],
  "a handler works for ada, and another process waits": [
    ...ada,
    { op: "start", which: "first" },
    { op: "start", which: "second" },
  ],
  "a claim was not answered yet": [
    ...ada,
    { op: "hold" },
    { op: "start", which: "first" },
  ],
  "a settlement was not answered yet": [
    ...ada,
    { op: "start", which: "first" },
    { op: "hold" },
    { op: "handler", of: "oldest", does: "return" },
  ],
  "a checkpoint was not answered yet": [
    ...ada,
    { op: "start", which: "first" },
    { op: "hold" },
    { op: "handler", of: "oldest", does: "save" },
  ],
  "a lease ended while the storage did not answer": [
    ...ada,
    { op: "start", which: "first" },
    { op: "hold" },
    { op: "pass", milliseconds: 60_000 },
    { op: "start", which: "second" },
  ],
  "a job was cancelled by the other process": [
    { op: "start", which: "first" },
    { op: "enqueue", owned: false, via: "first" },
    { op: "cancel", job: "oldest" },
  ],
  "ada signed out in the other process": [
    ...ada,
    { op: "start", which: "first" },
    { op: "sign out", via: "second" },
  ],
  "the application stopped, and another job waits": [
    { op: "enqueue", owned: false, via: "first" },
    { op: "enqueue", owned: false, via: "first" },
    { op: "start", which: "first" },
    { op: "stop", which: "first" },
  ],
  "the phone slept while a handler worked": [
    ...ada,
    { op: "start", which: "first" },
    { op: "jump", milliseconds: 3_600_000 },
  ],
  "the clock went back while a handler worked, and another process looks": [
    ...ada,
    { op: "start", which: "first" },
    { op: "jump", milliseconds: -3_600_000 },
    { op: "start", which: "second" },
    { op: "pass", milliseconds: 15_000 },
  ],
  "ada works, and nobody will hear of the next commit": [
    ...ada,
    { op: "start", which: "first" },
    { op: "lose" },
  ],
  "a handler disposes the application when it is aborted": [
    { op: "start", which: "first" },
    { op: "enqueue", owned: false, via: "first" },
    { op: "inside", at: "abort", act: { op: "dispose", which: "first" } },
  ],
  "the application is in the background and comes back": [
    ...ada,
    { op: "start", which: "first" },
    { op: "active", active: false },
    { op: "active", active: true },
  ],
};

const listOrders = (depth: number): RaceAct[][] => {
  if (depth === 0) {
    return [[]];
  }

  return listOrders(depth - 1).flatMap((order) =>
    RACE_ACTS.map(([act]) => [...order, act]),
  );
};

test.each(Object.entries(BEGINNINGS))(
  "%s: whatever comes next, every promise holds",
  PATIENCE,
  async (_name, beginning) => {
    for (const order of listOrders(DEPTH)) {
      const race = new Race();
      const story = [...beginning, ...order];

      for (const act of story) {
        await race.act(act);
      }

      await race.finish();

      if (race.problems.length > 0) {
        expect.fail(`${race.problems.join(", ")}: ${JSON.stringify(story)}`);
      }
    }
  },
);
