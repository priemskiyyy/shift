# @priemskiyyy/shift

Durable, typed jobs for React Native: a job is stored before it is acknowledged, and its handler runs only when the host grants an opportunity.

## Install

```sh
pnpm add @priemskiyyy/shift
```

A device build also needs a queue adapter, such as [`@priemskiyyy/shift-expo-sqlite`](../adapters/expo-sqlite) or [`@priemskiyyy/shift-op-sqlite`](../adapters/op-sqlite), and [`@priemskiyyy/shift-react-native`](../adapters/react-native) for the runtime. The core imports no framework or platform SDK, and `@priemskiyyy/shift/mock` replaces all of them in tests. It depends on Zod, for the records it persists, and Noble hashes only. Task schemas use Standard Schema, so any compatible validator works for your own tasks. A TypeScript project needs `moduleResolution` set to `bundler`, `node16` or `nodenext`.

## Use it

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

`enqueue()` resolves to `accepted`, `rejected` with a `ShiftError`, or `unknown`, and after `unknown` the same `request: { id }` recovers the job. Only misconfiguration throws.

## Options

| `new Shift` option | Meaning                                                                                                             |
| ------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `namespace`        | Names the queue inside storage.                                                                                     |
| `tasks`            | The registry. Each key is a task's identity.                                                                        |
| `runtime`, `queue` | Host capabilities and storage, both required.                                                                       |
| `scheduler`        | Native callback transport, optional.                                                                                |
| `network`          | Network evidence for `constraints.network`, optional.                                                               |
| `limits`           | `{ concurrency?, capacity? }`, default 1 and 10,000. Stored with the namespace, and the last Shift to open it wins. |
| `retention`        | `{ payload: Duration }` prunes the payload of old settled jobs at each `start()`.                                   |
| `installation`     | `{ identity }` requires a verified binding before claims. `null` waits for `jobs.installation.verify()`.            |

`task({ run })` also takes `version` (default 1), `input`, `output`, `checkpoint`, `owned`, `retry`, `constraints`, `timeout` and `migrations`.

Entry points: `.` (`Shift`, `task`, `ShiftError`, `RetryableJobError`, `PermanentJobError`), `./mock`, `./testing` and `./adapter`.

## Guarantees

- **Accepted means committed.** That is as durable as the queue adapter: the mock queue is ephemeral, and the SQLite queue uses full synchronous writes.
- **An unknown submission is recoverable** with the same request id and arguments, for as long as its receipt exists. Receipts survive pruning. Different arguments are `SUBMISSION_CONFLICT`.
- **A stale execution cannot write.** Every checkpoint and settlement re-checks a fenced lease, if the queue adapter's transactions are atomic. A lease does not cover remote effects: send `context.effect.key` as an idempotency key.
- **Foreground work stops with the app.** Handlers run while the runtime reports `appState()` as `active`. JavaScript cannot stop a handler that ignores its `signal`, so it keeps its slot until its promise settles.
- **Native delivery is not promised.** Scheduling intent is durable, and delivery time belongs to the operating system.
- **Observation starts nothing.** Handles, queries and diagnostics read committed state. Unknown network evidence keeps gated jobs queued.

Shift ran on two phones, an iPhone 12 Pro and a Samsung Galaxy A14: see [what was seen](../../docs/verification.md#on-real-phones). Nothing is promised about how often a system wakes an app.

## Documentation

[Getting started](../../docs/getting-started.md), [tasks](../../docs/tasks.md), [lifecycle](../../docs/lifecycle.md), [errors](../../docs/errors.md), [testing](../../docs/testing.md), [writing an adapter](../../docs/writing-an-adapter.md) and the [API reference](../../docs/api.md).

## License

MIT
