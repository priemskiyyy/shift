---
description: "Short, complete patterns for common jobs: an upload that is safe to replay, draining the queue from your own native callback, a restart test over real SQLite, ordering, and the web."
---

# Recipes

Each recipe is a whole file that compiles against the published packages. They build on [tasks](tasks.md) and [lifecycle](lifecycle.md).

## An upload that is safe to replay

A lease protects the queue's state, not the server. A request can be in flight when the app dies, the job is recovered later, and the handler sends it again. Two keys make that harmless: the `request.id` makes `enqueue()` idempotent when its answer is lost, and the `effect.key` is the idempotency key the server deduplicates on. Derive both from your own record, so the same photo can never be queued as two uploads.

```ts
import { Reach } from "@priemskiyyy/reach";
import { createMockNetwork, observed } from "@priemskiyyy/reach/mock";
import { z } from "zod";
import {
  PermanentJobError,
  RetryableJobError,
  Shift,
  task,
} from "@priemskiyyy/shift";
import { createMockQueue, createMockRuntime } from "@priemskiyyy/shift/mock";

const uploadPhoto = task({
  input: z.object({ photoId: z.string(), body: z.string() }),
  retry: { maxRetries: 5 },
  constraints: { network: "online" },
  timeout: { minutes: 2 },
  run: async ({ photoId, body }, context) => {
    const response = await fetch(`https://api.example.com/photos/${photoId}`, {
      method: "PUT",
      headers: { "Idempotency-Key": context.effect.key },
      body,
      signal: context.signal,
    });

    if (response.ok || response.status === 409) {
      return;
    }

    if (response.status === 429) {
      const retryAfter = response.headers.get("Retry-After") ?? "";

      throw new RetryableJobError("Rate limited", {
        seconds: Number.parseInt(retryAfter, 10),
      });
    }

    if (response.status >= 400 && response.status < 500) {
      throw new PermanentJobError(`Rejected with ${response.status}`);
    }

    throw new Error(`Server error ${response.status}`);
  },
});

const { adapter } = createMockNetwork({
  initial: {
    connection: { status: observed("connected") },
    internet: { status: observed("online") },
  },
});

export const jobs = new Shift({
  namespace: "uploads",
  runtime: createMockRuntime(),
  queue: createMockQueue(),
  network: new Reach({ adapter }),
  tasks: { uploadPhoto },
});

export const enqueuePhoto = (photoId: string, body: string) =>
  jobs.task("uploadPhoto").enqueue(
    { photoId, body },
    {
      request: { id: `upload:${photoId}` },
      effect: { key: `upload:${photoId}` },
    },
  );
```

- A `409` means the server already holds this upload from an earlier attempt, so the handler counts it as done.
- A `429` becomes a `RetryableJobError`, which sets the earliest retry. A `4xx` that a retry cannot fix is a `PermanentJobError`, and anything else is thrown and retried within `maxRetries`.
- A missing `Retry-After` parses to `NaN`, which is not a valid duration, so Shift ignores the hint and applies the backoff.
- After an `unknown` answer, call `enqueuePhoto` again with the same arguments: the request id recovers the original job. See [tasks](tasks.md#the-three-answers).
- Large bodies do not belong in the queue. A stored payload is at most 64 KiB, so keep a file path or an id in the input and read the file inside the handler.

## Drain from your own native callback

`expoBackgroundTask` covers Expo. Anything else that wakes your JavaScript, such as `react-native-background-fetch`, a WorkManager or `BGTaskScheduler` module of your own, or a silent push handler, drains the queue the same way: hand the wake to Shift, and let it run for a bounded time.

Shift services a wake only when `background.enable()` stored an intent for the same scheduler adapter, so the callback goes through a small adapter of your own. It registers nothing by itself: `reconcile` is where you start or stop your wake source.

```ts
import type {
  SchedulerAdapter,
  SchedulerHost,
  SchedulerObservation,
} from "@priemskiyyy/shift";
import { Shift, task } from "@priemskiyyy/shift";
import { createMockQueue, createMockRuntime } from "@priemskiyyy/shift/mock";

export const createWakeScheduler = (source: {
  start: () => Promise<void>;
  stop: () => Promise<void>;
}) => {
  let host: SchedulerHost | null = null;
  let registered = false;

  const observe = (): SchedulerObservation => ({
    availability: "available",
    registered,
    interval: null,
    inspected: host?.runtime.now() ?? 0,
    expiration: "soft-only",
    issues: [],
  });

  const adapter: SchedulerAdapter = {
    kind: "wake-source",
    signature: "v1",
    define: (current) => {
      host = current;

      return {
        inspect: async () => observe(),
        reconcile: async (intent) => {
          if (intent.enabled) {
            await source.start();
          } else {
            await source.stop();
          }

          registered = intent.enabled;

          return observe();
        },
        dispose: () => {
          host = null;
        },
      };
    },
  };

  // Call this from the wake source's callback, then tell the OS you are done.
  const drain = async (budget = 20_000) => {
    if (host === null) {
      return null;
    }

    return host.handle({
      id: host.runtime.randomUUID(),
      source: "native",
      signal: host.runtime.createAbortController().signal,
      budget,
    });
  };

  return { adapter, drain };
};

export const wake = createWakeScheduler({
  start: async () => {},
  stop: async () => {},
});

export const jobs = new Shift({
  namespace: "wake",
  runtime: createMockRuntime(),
  queue: createMockQueue(),
  scheduler: wake.adapter,
  tasks: { work: task({ run: () => {} }) },
});

jobs.background.define();
```

Call `jobs.background.define()` at module scope, so the callback can find a host on a cold launch, and `await jobs.background.enable()` from a user setting. In the callback, `await wake.drain()` returns a `RunReport`, and `null` before `define()`. The report is all zeros when the intent is disabled, so read `jobs.background.status` to tell "nothing to do" from "refused". The `expiration` stays `"soft-only"` unless your wake source tells you when the OS ends background time, in which case abort the signal you pass in. Do not call `jobs.run()` from such a callback: it is a foreground opportunity and starts nothing while the app is in the background. A wake source is device evidence of its own, and nothing here has been run on one: see [verification](verification.md).

## Restart tests over real SQLite

`createMockQueue()` models a restart by sharing state between two Shifts. To test the real engine, open the SQLite file yourself. `openNodeSqlite` from `@priemskiyyy/shift-sqlite/testing` opens a `node:sqlite` database inside a worker thread, so each connection behaves like a separate native one.

```ts
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Shift, task } from "@priemskiyyy/shift";
import { createMockRuntime } from "@priemskiyyy/shift/mock";
import { sqlite } from "@priemskiyyy/shift-sqlite";
import { openNodeSqlite } from "@priemskiyyy/shift-sqlite/testing";

const file = join(await mkdtemp(join(tmpdir(), "shift-")), "queue.db");
const runtime = createMockRuntime();
const tasks = { work: task({ run: () => {} }) };

const open = () =>
  new Shift({
    namespace: "restart",
    runtime,
    queue: sqlite({ kind: "node-sqlite", open: () => openNodeSqlite(file) }),
    tasks,
  });

const first = open();

await first.task("work").enqueue();
await first.dispose();

const second = open();

console.log((await second.run()).succeeded); // 1: the job survived the restart
await second.dispose();
```

Both Shifts share one mock runtime, so `runtime.advance` moves the clock for the restarted Shift as well, which lets a test expire a lease or a backoff across the restart.

## Ordering

Shift claims by priority, then by the time a job became eligible, then by arrival. That is first in, first out for jobs of one priority that never fail, except that every eighth claim takes the oldest eligible job. A job that fails waits for its backoff, so a job enqueued after it can finish first. There is no per-key ordering. If order matters, such as the messages of one chat, enqueue one job per chat and keep the pending items in its input or its checkpoint, so one job drains them in order.

## The web

No web storage adapter ships. `createMockQueue()` runs there and keeps jobs in memory, so they do not survive a reload. Use `Platform.OS` or a `.web.ts` module to build the Shift with the mock queue on the web and a SQLite adapter on a device. `reactNativeRuntime` works unchanged on `react-native-web`, because that package maps `AppState` to the page's visibility.
