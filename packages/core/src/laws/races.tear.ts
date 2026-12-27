import { choice, expect, host, test } from "@anomaly/tear/mbt";
import type { Choice } from "@anomaly/tear/mbt";

import type { RaceAct } from "src/laws/Race.fixture";
import { Race } from "src/laws/Race.fixture";
import { RACE_ACTS } from "src/laws/raceActs.fixture";

/*
 * Who comes first. Two processes share one storage, and in between a handler returns, throws or saves, the
 * storage holds its answers back, a person signs out, the application goes to the background, a lease ends
 * and the clock of the phone is set. Tear picks the order, and shortens what fails.
 *
 * What it checks stays true whatever the order was: docs/internals/architecture.md ("Invariants"),
 * docs/ownership.md ("Generations") and docs/lifecycle.md.
 */
const race = host<
  Race,
  RaceAct,
  null,
  { problems: string[]; labels: string[] }
>({
  open: () => new Race(),
  act: async (world, act) => {
    await world.act(act);

    return null;
  },
  observe: (world) => ({
    problems: [...world.problems],
    labels: [...world.labels],
  }),
  close: async () => {},
});

const CHOICES: Choice<RaceAct>[] = RACE_ACTS.map(([act, weight]) =>
  choice<RaceAct>(act, weight),
);

export default test<RaceAct, undefined, { race: typeof race }>({
  id: "who-comes-first",
  description:
    "Two processes over one storage, late answers, people, clocks and the background: nothing that was accepted is gone, one job runs at a time, a late one saves nothing, and nothing runs for somebody who left.",
  maxSteps: 40,
  hosts: { race },
  cover: { succeeded: 20, cancelled: 5, saved: 5, "not saved": 1 },
  choices: () => CHOICES,
  act: ({ hosts }, act) => {
    hosts.race.send(act);
  },
  check: (world) => {
    const { problems, labels } = world.snapshots.race;

    for (const label of labels) {
      world.collect(label);
    }

    expect(problems, "every promise holds").toEqual([]);
  },
});
