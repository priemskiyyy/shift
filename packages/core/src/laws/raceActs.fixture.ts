import type { Place, RaceAct } from "src/laws/Race.fixture";

/** What a handler does itself, before its first `await`. */
const INSIDE: RaceAct[] = [
  { op: "enqueue", owned: false, via: "first" },
  { op: "stop", which: "first" },
  { op: "dispose", which: "first" },
  { op: "active", active: false },
  { op: "cancel", job: "oldest" },
  { op: "sign out", via: "first" },
  { op: "pause", via: "second" },
  { op: "hold" },
];

/** What the application does when Shift tells it something, in the middle of whatever Shift was doing. */
const TOLD: RaceAct[] = [
  { op: "stop", which: "first" },
  { op: "dispose", which: "first" },
  { op: "sign out", via: "first" },
];

const LISTENERS: Place[] = ["abort", "diagnostic", "status", "job", "owner"];

/** Whatever may happen in a race, and how often a story should have it. */
export const RACE_ACTS: [RaceAct, number][] = [
  [{ op: "enqueue", owned: false, via: "first" }, 10],
  [{ op: "enqueue", owned: true, via: "second" }, 10],
  [{ op: "start", which: "first" }, 12],
  [{ op: "start", which: "second" }, 8],
  [{ op: "stop", which: "first" }, 3],
  [{ op: "stop", which: "second" }, 2],
  [{ op: "dispose", which: "first" }, 2],
  [{ op: "dispose", which: "second" }, 1],
  [{ op: "open", which: "first" }, 4],
  [{ op: "open", which: "second" }, 2],
  [{ op: "active", active: false }, 3],
  [{ op: "active", active: true }, 6],
  [{ op: "handler", of: "oldest", does: "return" }, 9],
  [{ op: "handler", of: "newest", does: "return" }, 5],
  [{ op: "handler", of: "oldest", does: "throw" }, 4],
  [{ op: "handler", of: "newest", does: "give up" }, 1],
  [{ op: "handler", of: "newest", does: "yield" }, 3],
  [{ op: "handler", of: "newest", does: "save" }, 5],
  [{ op: "handler", of: "oldest", does: "save" }, 3],
  [{ op: "cancel", job: "oldest" }, 2],
  [{ op: "cancel", job: "newest" }, 2],
  [{ op: "sign in", via: "first" }, 9],
  [{ op: "sign out", via: "second" }, 3],
  [{ op: "pause", via: "first" }, 2],
  [{ op: "resume", via: "second" }, 3],
  [{ op: "hold" }, 4],
  [{ op: "let go" }, 5],
  [{ op: "pass", milliseconds: 1000 }, 12],
  [{ op: "pass", milliseconds: 15_000 }, 4],
  [{ op: "pass", milliseconds: 60_000 }, 5],
  [{ op: "jump", milliseconds: -3_600_000 }, 1],
  [{ op: "jump", milliseconds: 3_600_000 }, 1],
  [{ op: "lose" }, 4],
  [
    {
      op: "at once",
      acts: [
        { op: "sign out", via: "first" },
        { op: "enqueue", owned: false, via: "first" },
      ],
    },
    2,
  ],
  ...INSIDE.map((act): [RaceAct, number] => [
    { op: "inside", at: "handler", act },
    1,
  ]),
  ...LISTENERS.flatMap((at) =>
    TOLD.map((act): [RaceAct, number] => [{ op: "inside", at, act }, 1]),
  ),
];
