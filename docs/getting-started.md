---
description: "Install Shift, define a task, enqueue a job over the in-memory test queue, run it and read the result, then move the same code to a durable SQLite queue on a device."
---

# Getting started

```ts
import { z } from "zod";
import { Shift, task } from "@priemskiyyy/shift";
import { createMockQueue, createMockRuntime } from "@priemskiyyy/shift/mock";

const jobs = new Shift({
  namespace: "getting-started",
  runtime: createMockRuntime(),
  queue: createMockQueue(),
  tasks: {
    greet: task({
      input: z.object({ name: z.string() }),
      output: z.string(),
      run: ({ name }) => `Hello, ${name}`,
    }),
  },
});

const queued = await jobs.task("greet").enqueue({ name: "Ada" });
```

The rest of this page runs that job, reads its result and then replaces the two mock parts with real ones.

## Install

```sh
pnpm add @priemskiyyy/shift zod
```

Every package is ESM only. A TypeScript project needs TypeScript 5.4 or later. The `@priemskiyyy/shift/mock` and `/adapter` subpath imports resolve under `moduleResolution` `bundler`, `node16` and `nodenext`, and under the classic `node` setting through `typesVersions`; Expo's base tsconfig uses `bundler`. Metro must keep package exports enabled, the default since React Native 0.79. `exactOptionalPropertyTypes` is supported: see [optional fields](tasks.md#what-is-stored).

The core has two runtime dependencies of its own: Zod, for the records it persists, and Noble hashes, for submission fingerprints. Task schemas use [Standard Schema](https://standardschema.dev), so any compatible validator works for your own tasks. Zod stays a dependency of the core either way, because the core parses its persisted records with it. A device build also needs a runtime, a queue adapter and an SDK for each, which [the next sections](#persist-the-queue) install.

## Run the job

`enqueue()` accepts the job and returns. It does not run it: the handler runs when something grants an opportunity. `jobs.run()` grants one foreground opportunity and answers with a report.

<!-- snippet: fragment -->

```ts
if (queued.status !== "accepted") {
  throw new Error(`The job was not accepted: ${queued.status}`);
}

const report = await jobs.run();

console.log(report.succeeded); // 1
```

`createMockRuntime()` is a runtime whose clock moves only when the test says so, so nothing in this page waits on a timer. See [testing](testing.md).

## Read the result

A job handle is a passive view. `wait()` resolves once the job is finished, here at once, because `run()` already finished it. Nothing else would finish it: `wait()` never starts work, so without `start()`, `run()` or a native callback it does not resolve. Pass `timeout` to bound it.

<!-- snippet: fragment -->

```ts
const finished = await queued.job.wait();

if (finished.status === "ready" && finished.value.state === "succeeded") {
  console.log(finished.value.output); // "Hello, Ada", typed as string | null
}
```

`output` exists only on a succeeded job, so the type narrows in exactly that branch. It is `null` when the job's payload was pruned or its task version is no longer compatible, so a succeeded job whose output is gone is never mistaken for one that produced nothing. `queued.job.get()` returns the last snapshot synchronously. It is `{ status: "uninitialized" }` until the handle has been read, subscribed to or waited on, so call `await queued.job.read()` to fetch a fresh snapshot. Neither starts work.

## Handle every answer

`enqueue()` does not throw for a runtime condition. It resolves to one of three answers:

<!-- snippet: fragment -->

```ts
const input = { name: "Grace" };
const request = { id: "greet-grace-1" };
const answer = await jobs.task("greet").enqueue(input, { request });

if (answer.status === "rejected") {
  console.log(answer.error.code); // for example "CAPACITY" or "VALIDATION"
}

if (answer.status === "unknown") {
  // The commit may have happened. The same request id and input recover the original job.
  const recovered = await jobs.task("greet").enqueue(input, {
    request: answer.request,
  });

  console.log(recovered.status);
}

await jobs.dispose();
```

Only misconfiguration throws, and always as a `ShiftError` with a `code`. See [errors](errors.md) for every code and how to branch on it.

## Persist the queue

The in-memory queue disappears with the process. On a device, use a SQLite queue adapter and the React Native runtime. This page uses Expo SQLite; `@priemskiyyy/shift-op-sqlite` is the alternative over `@op-engineering/op-sqlite`, and [storage](storage.md#choosing-a-sqlite-adapter) compares them.

```sh
pnpm add @priemskiyyy/shift-react-native @priemskiyyy/shift-sqlite @priemskiyyy/shift-expo-sqlite expo-sqlite expo-crypto
```

```ts
import { AppState } from "react-native";
import * as Crypto from "expo-crypto";
import * as SQLite from "expo-sqlite";
import { z } from "zod";
import { Shift, task } from "@priemskiyyy/shift";
import { reactNativeRuntime } from "@priemskiyyy/shift-react-native";
import { expoSqlite } from "@priemskiyyy/shift-expo-sqlite";

export const jobs = new Shift({
  namespace: "app-v1",
  runtime: reactNativeRuntime({
    appState: AppState,
    randomUUID: Crypto.randomUUID,
  }),
  queue: expoSqlite({ sdk: SQLite, database: { name: "shift.db" } }),
  tasks: {
    greet: task({
      input: z.object({ name: z.string() }),
      output: z.string(),
      run: ({ name }) => `Hello, ${name}`,
    }),
  },
});
```

The task, the enqueue call and the handle are unchanged. `randomUUID` is any function that returns a unique string: `expo-crypto` here, or `react-native-uuid`, `react-native-quick-crypto` and the like in a bare React Native app. The `namespace` names the queue inside the database. Limits belong to the namespace and the last Shift to open it wins, so build the Shift, with its `limits`, once at module scope and share it with every entry point. See [storage](storage.md#namespaces-and-limits).

## Run in the foreground

`start()` opens storage and lets Shift execute jobs while the application is active. It stops when the application leaves the foreground and resumes when it returns.

<!-- snippet: fragment -->

```ts
await jobs.start();

await jobs.task("greet").enqueue({ name: "Ada" });
```

Accepting a job after `start()` triggers a foreground pass, so the handler runs soon after. Without `start()` or `run()`, a job waits. Work that must also run while the application is closed needs a native scheduler: see [Expo setup](expo.md) and [lifecycle](lifecycle.md#opportunities).

## Next

- [Tasks](tasks.md) covers retries, checkpoints, yielding and enqueue options.
- [Recipes](recipes.md) shows a replay-safe upload, a native callback of your own and a restart test over SQLite.
- [React](react.md) binds jobs to components.
- [Testing](testing.md) covers the mock runtime, queue and scheduler.
- [Errors](errors.md) lists every code.
