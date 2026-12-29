---
description: "Shift is a typed, durable job queue for React Native: work is stored before it is acknowledged, handlers run only when the host grants an opportunity, and checkpoints survive restarts."
---

# What Shift is

Shift stores a job before it answers, runs the job's handler when the application or the operating system gives it a chance, and keeps what the handler saved, so a restart continues instead of starting over.

```ts
import { z } from "zod";
import { Shift, task } from "@priemskiyyy/shift";
import { createMockQueue, createMockRuntime } from "@priemskiyyy/shift/mock";

const jobs = new Shift({
  namespace: "example",
  runtime: createMockRuntime(),
  queue: createMockQueue(),
  tasks: {
    double: task({
      input: z.number(),
      output: z.number(),
      run: (input) => input * 2,
    }),
  },
});

const queued = await jobs.task("double").enqueue(21);

if (queued.status === "accepted") {
  await jobs.run();

  const finished = await queued.job.wait();

  if (finished.status === "ready" && finished.value.state === "succeeded") {
    console.log(finished.value.output); // 42, typed as number | null
  }
}

await jobs.dispose();
```

`createMockQueue()` keeps jobs in memory. On a device, a SQLite queue adapter replaces it and the jobs survive a restart: see [getting started](getting-started.md).

## Three things, kept apart

- **A job** is accepted work. `enqueue()` answers `accepted` only after the queue committed the job, so a job that was acknowledged is a job that is stored. That holds for the queue you chose: the mock queue is ephemeral, and SQLite is as durable as its [journal and synchronous mode](storage.md#durability).
- **An execution** is one authorized run of a job. A fenced lease authorizes it, and every write the handler makes is checked against that lease. A handler that lost its lease cannot checkpoint or settle. The lease protects the queue's state, not a remote effect: see [tasks](tasks.md#effects-and-idempotency).
- **An opportunity** is a chance to execute. It is `jobs.run()`, foreground work after `jobs.start()` while the app is active, or a native callback. Constructing a Shift, enqueueing, reading and observing grant none. Nothing promises when the operating system delivers a native callback: see [lifecycle](lifecycle.md#opportunities).

## Why not a loop over AsyncStorage

A queue in application code is easy to write and hard to make right:

- **Answers, not exceptions.** `enqueue()` resolves to `accepted`, `rejected` with a coded error, or `unknown` when the commit may have happened. After `unknown`, enqueue again with the same `request.id` to recover the original job. See [errors](errors.md).
- **Progress that survives.** A handler saves a typed checkpoint, yields or defers, and the next opportunity continues from it. A crash loop with no new checkpoint is quarantined instead of repeating forever.
- **Typed from the registry.** The registry key is the task identity. Input, output and checkpoint types follow the schemas, and a schema's output type never leaks into what is stored.
- **Passive observation.** Handles, queries, React hooks and devtools read committed state and never start work.
- **No lock-in, no bundling.** Adapters import no SDK. You pass in the Expo or React Native module your application already set up.

## What Shift is not

Shift does not run a handler exactly once and cannot undo a remote effect. It has no recurrence, no exact wake schedule, no transactional outbox and no remote workers. Authorization stays with your backend. [Verification](verification.md) lists what has been exercised, also on two phones, an iPhone 12 Pro and a Samsung Galaxy A14.

## Where to go next

- [Getting started](getting-started.md) runs a first job, then moves it to SQLite.
- [Tasks](tasks.md) covers schemas, retries, checkpoints and enqueue options.
- [Lifecycle](lifecycle.md) covers `start`, `run`, native scheduling and observation.
- [Expo setup](expo.md) wires the device adapters.
- [Errors](errors.md) lists every code and how to branch on it.
