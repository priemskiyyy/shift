import type { Act, Order } from "src/laws/Act.fixture";
import { LEASE } from "src/laws/constants.fixture";

export const createOrder = (order: Partial<Order> = {}): Order => ({
  steps: [],
  person: null,
  priority: 0,
  delay: 0,
  expires: null,
  request: null,
  dedupe: null,
  ...order,
});

const enqueue = (order: Partial<Order> = {}): Act => ({
  act: "enqueue",
  order: createOrder(order),
});

const die: Act = { act: "die", job: 0, saves: false };
const waitForLease: Act = { act: "pass", milliseconds: LEASE };
const second: Act = { act: "pass", milliseconds: 1000 };
const run: Act = { act: "run" };
const wake: Act = { act: "wake" };

/** The stories that luck hardly ever tells, each to its end. */
export const STORIES = {
  "a job crashes the application at each start": [
    enqueue(),
    ...[1, 2, 3].flatMap(() => [die, waitForLease, run, second]),
    run,
  ],
  "a job saves a checkpoint before each crash": [
    enqueue(),
    ...[1, 2, 3, 4].flatMap((): Act[] => [
      { act: "die", job: 0, saves: true },
      waitForLease,
      run,
      second,
    ]),
  ],
  "a job crashes twice, saves a checkpoint, and crashes twice again": [
    enqueue(),
    ...[false, false, true, false, false].flatMap((saves): Act[] => [
      { act: "die", job: 0, saves },
      waitForLease,
      run,
      second,
    ]),
    run,
  ],
  "a process wakes after its job was done by another": [
    enqueue(),
    die,
    waitForLease,
    run,
    second,
    run,
    wake,
  ],
  "a process wakes while its job waits again": [
    enqueue(),
    die,
    waitForLease,
    run,
    wake,
    second,
    run,
  ],
  "a phone sleeps longer than a lease in each run, and the job is never blamed":
    [
      enqueue(),
      ...[1, 2, 3, 4].flatMap((): Act[] => [
        die,
        waitForLease,
        { act: "give-back" },
        second,
      ]),
      run,
    ],
  "a phone sleeps while its job is cancelled": [
    enqueue(),
    die,
    { act: "cancel", job: 0 },
    waitForLease,
    { act: "give-back" },
  ],
  "a person signs out during an effect": [
    { act: "activate", person: "ada" },
    enqueue({ person: "ada" }),
    die,
    { act: "revoke", person: "ada" },
    { act: "activate", person: "ada" },
    enqueue({ person: "ada" }),
    wake,
    run,
  ],
  "a person is paused and comes back during an effect": [
    { act: "activate", person: "ada" },
    enqueue({ person: "ada" }),
    die,
    { act: "pause", person: "ada" },
    { act: "resume", person: "ada" },
    wake,
    second,
    run,
  ],
  "a person is paused and comes back, and the next pass finds the job": [
    { act: "activate", person: "ada" },
    enqueue({ person: "ada" }),
    die,
    { act: "pause", person: "ada" },
    { act: "resume", person: "ada" },
    run,
    second,
    run,
    wake,
  ],
  "a start deadline passes while its owner is paused": [
    { act: "activate", person: "ada" },
    enqueue({ person: "ada", expires: 30_000 }),
    { act: "pause", person: "ada" },
    { act: "pass", milliseconds: 60_000 },
    run,
    { act: "resume", person: "ada" },
    run,
  ],
  "a person who is paused signs out, and another session begins": [
    { act: "activate", person: "ada" },
    enqueue({ person: "ada" }),
    { act: "pause", person: "ada" },
    run,
    { act: "revoke", person: "ada" },
    { act: "activate", person: "ada" },
    enqueue({ person: "ada" }),
    { act: "pause", person: "ada" },
    run,
  ],
  "a job is cancelled during its effect": [
    enqueue({ dedupe: "join-active" }),
    die,
    { act: "cancel", job: 0 },
    wake,
    enqueue({ dedupe: "join-active" }),
    run,
  ],
  "a job is cancelled during its effect, and its process is gone": [
    enqueue(),
    die,
    { act: "cancel", job: 0 },
    run,
  ],
  "an application is dead longer than a start deadline": [
    enqueue({ expires: 30_000, dedupe: "join-pending", request: "one" }),
    { act: "pass", milliseconds: 60_000 },
    { act: "restart" },
    enqueue({ dedupe: "join-pending" }),
    run,
  ],
  "an update takes the retries away while a job waits, and the same request finds it":
    [
      enqueue({ steps: ["fail"], request: "one" }),
      { act: "update", maxRetries: 0 },
      enqueue({ steps: ["fail"], request: "one" }),
      run,
      { act: "pass", milliseconds: 5000 },
      run,
    ],
  "the clock goes back while a job waits for its retry": [
    enqueue({ steps: ["fail"] }),
    run,
    { act: "jump", milliseconds: -3_600_000 },
    { act: "pass", milliseconds: 5000 },
    run,
    { act: "jump", milliseconds: 3_600_000 },
    run,
  ],
  "the clock goes back far after a process died with its job": [
    enqueue(),
    die,
    enqueue(),
    { act: "jump", milliseconds: -365 * 24 * 3_600_000 },
    run,
    { act: "pass", milliseconds: 59_999 },
    run,
    { act: "pass", milliseconds: 1 },
    run,
    second,
    run,
  ],
  "the clock goes back far while a process works, and it still saves": [
    enqueue(),
    die,
    { act: "jump", milliseconds: -365 * 24 * 3_600_000 },
    run,
    { act: "pass", milliseconds: 59_999 },
    wake,
  ],
  "the clock goes forward while a job runs": [
    enqueue(),
    die,
    { act: "jump", milliseconds: 3_600_000 },
    wake,
    run,
    second,
    run,
  ],
} satisfies Record<string, Act[]>;
