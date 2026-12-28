---
name: write-adapter
description: "Use when connecting something that the shipped packages of @priemskiyyy/shift do not cover: another SQLite driver, another storage, a source of network evidence, another background scheduler or another host runtime. Covers which contract to take, what each one has to guarantee, a commit whose answer is lost, keeping unknown unknown, and proving it with the conformance suites. Not for declaring tasks or enqueueing jobs (durable-jobs)."
metadata:
  purpose: "Teach adapters that supply a transaction, a connection or a fact and no rule of the queue, are cold until asked, never guess, and are proven with the shared suites over the real thing."
  type: core
  library: "@priemskiyyy/shift"
  library_version: "0.1.0-rc.0"
sources:
  - src/adapter.ts
  - src/types/QueueDatabase.ts
  - src/types/QueueTransaction.ts
  - src/types/NetworkProvider.ts
  - src/types/SchedulerAdapter.ts
  - src/types/ShiftRuntime.ts
  - src/testing/testQueueAdapter.ts
  - src/testing/testNetworkProvider.ts
  - priemskiyyy/shift:docs/writing-an-adapter.md
requires:
  - durable-jobs
---

# Writing an adapter

An adapter maps something the application already has onto a contract of Shift. The rules of the queue live in the core. If you write one about leases, retries, owners or order, it is in the wrong place.

| You have                         | Write                                                                | Prove it with         |
| -------------------------------- | -------------------------------------------------------------------- | --------------------- |
| another SQLite driver            | a mapping onto `SqliteDatabase` for `sqlite()`, never a queue        | `testQueueAdapter`    |
| a storage that is no SQLite      | a `QueueDatabase`, and `open` ends with `QueueSession.open`          | `testQueueAdapter`    |
| something that knows the network | a `NetworkProvider`: `read` and `subscribe`                          | `testNetworkProvider` |
| another thing that wakes the app | a `SchedulerAdapter`: `kind`, `signature`, `define(host)`            | tests of your own     |
| another host                     | a `ShiftRuntime`, by spreading an existing one and changing a member | tests of your own     |

## Rules

- The factory is cold. Creating the adapter calls nothing on the SDK.
- Take the SDK as an option `sdk` and type only what you call. Never import it at runtime.
- Copy the options when the adapter is made.
- Close only what you opened yourself.
- Report `"unknown"` when the SDK cannot tell. Never make it `true` or `false`.
- Take time, timers and ids from the runtime and never from the host.
- Read the SDK's source in the version you support, the native part too. A type says what a call accepts and not what it does.

## A SQLite driver

```ts
import { sqlite } from "@priemskiyyy/shift-sqlite";
import type { QueueAdapter } from "@priemskiyyy/shift";
import type { SqliteRow, SqliteValue } from "@priemskiyyy/shift-sqlite";

type DriverLike = {
  open: (options: { name: string }) => Promise<{
    query: (sql: string, values: SqliteValue[]) => Promise<SqliteRow[]>;
    changes: () => Promise<number>;
    close: () => Promise<void>;
  }>;
};

export const driverSqlite = (options: {
  sdk: DriverLike;
  database: { name: string };
}): QueueAdapter => {
  const { sdk } = options;
  const database = { ...options.database };

  return sqlite({
    kind: "driver-sqlite",
    open: async () => {
      const connection = await sdk.open(database);

      return {
        execAsync: async (sql) => {
          await connection.query(sql, []);
        },
        runAsync: async (sql, values) => {
          await connection.query(sql, values);

          return { changes: await connection.changes() };
        },
        getFirstAsync: async (sql, values) =>
          (await connection.query(sql, values))[0] ?? null,
        getAllAsync: (sql, values) => connection.query(sql, values),
        closeAsync: () => connection.close(),
      };
    },
  });
};
```

- `open` has to give a connection of its own each time. A shared one mixes the transactions of the application into Shift's.
- A connection runs its statements in the order in which they were given. A pool of connections or threads behind one handle breaks `BEGIN` and `COMMIT`.
- Every call answers with a promise, also when the driver throws at once.
- The engine picks the journal itself from the SQLite it loaded. Do not set one.

## Another storage

- `transaction(operation)` runs `operation` once, alone, and takes everything back when it throws. `read(operation)` sees one consistent moment.
- `namespace.write` and `slots.write` create a record or replace it.
- Leave the jobs of a `paused` owner out of `jobs.candidates`, and only those. The jobs of a revoked owner must be found, or they are never cancelled.
- Skip a row that cannot be parsed and count it in `candidates().unreadable`. Never delete it, and never fail the scan.
- Say `coordination: "database"` only if other processes see the same lock.
- A commit whose outcome you cannot learn throws `new ShiftError({ code: "SUBMISSION_UNKNOWN", message })`. A failure that certainly stored nothing is `QUEUE_IO`. When in doubt it is unknown: a wrong `QUEUE_IO` makes the user do it twice.

## Network evidence

```ts
import type { NetworkProvider } from "@priemskiyyy/shift";

type LinkLike = {
  current: () => Promise<{ connected?: boolean; metered?: boolean }>;
  watch: (listener: () => void) => { stop: () => void };
};

export const linkEvidence = (sdk: LinkLike): NetworkProvider => ({
  read: async () => {
    const { connected, metered } = await sdk.current();

    if (connected !== true) {
      return {
        online: connected === false ? false : "unknown",
        unmetered: connected === false ? false : "unknown",
      };
    }

    return {
      online: true,
      unmetered: metered === undefined ? "unknown" : !metered,
    };
  },
  subscribe: (listener) => {
    const watching = sdk.watch(() => listener());

    return () => watching.stop();
  },
});
```

A gated job runs only on exactly `true`, and `read` has one second before each claim.

## A scheduler

`define(host)` installs the callback and registers nothing. The callback gives `host.handle({ id, source: "native", signal, budget })` the opportunity and answers the system in its own terms. `reconcile(intent)` registers or unregisters, then looks again. `signature` names every registration option, because Shift refuses a wake whose stored intent has another one until `refresh()` stores the new one.

## Prove it

```ts
import { test } from "vitest";
import { testQueueAdapter } from "@priemskiyyy/shift/testing";
import type { QueueAdapter } from "@priemskiyyy/shift";

declare const createQueue: () => Promise<{
  queue: QueueAdapter;
  remove: () => Promise<void>;
}>;

const request = {
  namespace: "conformance",
  configuration: {
    concurrency: 2,
    capacity: 100,
    installation: null,
    requireBinding: false,
  },
};

testQueueAdapter({
  test,
  create: async () => {
    const { queue, remove } = await createQueue();
    const first = await queue.open(request);
    const second = await queue.open(request);

    return {
      first,
      second,
      dispose: async () => {
        await first.close();
        await second.close();
        await remove();
      },
    };
  },
});
```

Run the suite over the real storage, with two real connections. A fake that you wrote agrees with your reading of the SDK. And write the tests that no suite can: lose the answer of `BEGIN` and of `COMMIT` once each, fill the disk, and store a damaged row. `openNodeSqlite` from `@priemskiyyy/shift-sqlite/testing` is a real connection to wrap.

## Common mistakes

- **`{ name, location: undefined }` in place of `{ name }`.** Native code can ask whether the key is there. Leave the key out.
- **`!value` for a reachability that was not measured.** That makes it "offline", and a job waits for a network that is there. Answer `"unknown"`.
