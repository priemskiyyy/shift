---
description: "Test code that uses Shift with the mock runtime, queue and scheduler, narrow enqueue answers with accepted(), control time without sleeping, and run the conformance suite against a queue adapter."
---

# Testing

```ts
import { expect, test } from "vitest";
import { Shift, task, RetryableJobError } from "@priemskiyyy/shift";
import {
  accepted,
  createMockQueue,
  createMockRuntime,
} from "@priemskiyyy/shift/mock";

test("a retryable failure runs again after its backoff, without waiting", async () => {
  const runtime = createMockRuntime();
  let calls = 0;

  const jobs = new Shift({
    namespace: "retry",
    runtime,
    queue: createMockQueue(),
    tasks: {
      flaky: task({
        retry: { maxRetries: 1 },
        run: () => {
          calls += 1;

          if (calls === 1) {
            throw new RetryableJobError("busy");
          }
        },
      }),
    },
  });

  const job = accepted(await jobs.task("flaky").enqueue());

  await jobs.run();
  expect((await jobs.run()).started).toBe(0);

  await runtime.advance(2500);
  await jobs.run();

  expect(await job.read()).toMatchObject({
    value: { state: "succeeded", counts: { failure: 1, execution: 2 } },
  });
  await jobs.dispose();
});
```

Shift's own tests follow the same rules: flat `test()` calls, no sleeps, no shared state between tests, and a barrier wherever two things must be ordered.

Vitest runs these packages as they ship. Jest does not transform `node_modules` by default, and Shift, Zod and Noble hashes are ESM only, so add them to `transformIgnorePatterns`, next to the entries your preset already lists:

```js
module.exports = {
  preset: "jest-expo",
  transformIgnorePatterns: [
    "node_modules/(?!(\\.pnpm|(jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|@priemskiyyy/.*|@noble/hashes|zod))",
  ],
};
```

## The mock runtime

`createMockRuntime({ now? })` is a `ShiftRuntime` with a manually advanced clock and a controllable application state. Wall time starts at `1_000_000` unless `now` says otherwise. That clock is where every absolute time in a test comes from: write `runtime.now() + 3_600_000` for an `expires.at`, not `Date.now()`.

| Member                  | Does                                                                                                   |
| ----------------------- | ------------------------------------------------------------------------------------------------------ |
| `advance(milliseconds)` | Moves wall and monotonic time, firing every timer that falls due in order and letting promises settle. |
| `flush()`               | Lets pending promise work settle without moving time.                                                  |
| `setAppState(state)`    | Sets `"active"`, `"inactive"`, `"background"` or `"unknown"` and notifies subscribers.                 |
| `pendingTimers()`       | The number of timers still armed, to assert that disposal released them.                               |
| `now()`, `monotonic()`  | The two clocks.                                                                                        |

Identifiers are `mock-<n>-<m>`, and `random()` always returns 0.5, so jittered backoff is deterministic: with the default backoff the first retry waits 2.5 seconds. Time never passes unless a test calls `advance`.

## The mock queue

`createMockQueue()` is an ephemeral, atomic, in-process queue. Every Shift built from the same queue and namespace shares its state, so a restart is a test that disposes one Shift and builds another:

<!-- snippet: fragment -->

```ts
const runtime = createMockRuntime();
const queue = createMockQueue();

const first = new Shift({ namespace: "restart", runtime, queue, tasks });
const queued = accepted(await first.task("work").enqueue());

await first.dispose();

const second = new Shift({ namespace: "restart", runtime, queue, tasks });

console.log((await second.run()).succeeded); // the job survived the "restart"
```

`tasks` is any registry with a task named `work`. Like the SQLite queue, the mock queue adopts new limits when a namespace is reopened, and refuses a different answer to whether an `installation` binding is required.

## accepted()

`enqueue()` answers `accepted`, `rejected` or `unknown`. A test that expects acceptance narrows it with `accepted(result)`, which returns the job handle and throws a plain error naming the actual status otherwise, with the code and message of a rejection. In application code, branch on `status` instead.

Assert the other answers directly. Here `jobs` has a task named `work` that takes no input, and a negative delay is not a valid option:

<!-- snippet: fragment -->

```ts
const answer = await jobs
  .task("work")
  .enqueue({ timing: { delay: { seconds: -1 } } });

expect(answer).toMatchObject({
  status: "rejected",
  error: { code: "VALIDATION" },
});
```

## Controlling order without sleeping

A handler that must stay running while the test acts on it waits for a promise the test holds:

<!-- snippet: fragment -->

```ts
test("a cancelled handler cannot record success even when its work completes", async () => {
  const runtime = createMockRuntime();
  let release = () => {};

  const barrier = new Promise<void>((resolve) => {
    release = resolve;
  });

  const jobs = new Shift({
    namespace: "cancel",
    runtime,
    queue: createMockQueue(),
    tasks: { sync: task({ run: () => barrier }) },
  });

  const job = accepted(await jobs.task("sync").enqueue());
  const run = jobs.run();

  await runtime.flush();
  expect(await job.cancel()).toMatchObject({ status: "requested" });
  release();
  await run;

  expect(await job.read()).toMatchObject({ value: { state: "cancelled" } });
  await jobs.dispose();
});
```

Use `runtime.advance` for timers, `runtime.flush` to let a started handler reach its first await, and held promises for everything else. A test that needs `setTimeout` to elapse is a test of the host, not of Shift.

## The mock scheduler

`createMockScheduler()` stands in for a native scheduler. Defining and enabling it never delivers work. The test delivers a callback explicitly:

<!-- snippet: fragment -->

```ts
const scheduler = createMockScheduler();
const runtime = createMockRuntime();

const jobs = new Shift({
  namespace: "native",
  runtime,
  queue: createMockQueue(),
  scheduler,
  tasks: { work: task({ run: () => {} }) },
});

jobs.background.define();
await jobs.background.enable();

console.log(scheduler.controls.registered()); // true
console.log((await scheduler.controls.deliver()).started); // 0 until a job exists
```

`scheduler.controls.deliver({ budget?, signal? })` runs one native opportunity and resolves with its `RunReport`. `budget` is a `Duration`, as in `run({ budget })`, and defaults to 20 seconds. It throws `UNAVAILABLE` until `background.define()` ran. `scheduler.controls.availability(value)` sets what the scheduler reports (`"available"`, `"restricted"`, `"unavailable"` or `"unknown"`), and `registered()` says whether a registration exists.

## Network and installation

A `network` in a test is a real `Reach` over `createMockNetwork` from `@priemskiyyy/reach/mock`, and the test says what it reports:

```ts
import { Reach } from "@priemskiyyy/reach";
import { createMockNetwork, observed } from "@priemskiyyy/reach/mock";

export const source = createMockNetwork({
  initial: {
    connection: { status: observed("connected") },
    internet: { status: observed("online") },
  },
});

export const network = new Reach({ adapter: source.adapter });

source.emit({ connection: { status: observed("disconnected") } });
```

A fact that is left out is unknown, and keeps a gated job queued. `installation: { identity: null }` keeps jobs unclaimed until the test calls `jobs.installation.verify`.

## A queue adapter

`testQueueAdapter` from `@priemskiyyy/shift/testing` registers the conformance checks every queue adapter must pass, through your own test function, so it needs no test runner of its own. See [writing an adapter](writing-an-adapter.md#the-conformance-suite).

## React and devtools

The bindings are tested over the same mocks. Render with `@testing-library/react` in jsdom, build the Shift from `createMockRuntime()` and `createMockQueue()`, and assert that mounting a hook runs no handler: [react](react.md#testing).
