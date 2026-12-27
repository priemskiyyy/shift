---
description: "Write a Shift adapter: an SDK mapping over a structural Like type, a queue adapter over the /adapter protocol, a scheduler, a network provider or a runtime, and the conformance suites for queue adapters and network providers."
---

# Writing an adapter

An adapter maps something the application already has, an SDK module, onto a contract Shift owns. This is the whole of the Expo SQLite adapter:

```ts
import { sqlite } from "@priemskiyyy/shift-sqlite";
import type { SqliteDatabase } from "@priemskiyyy/shift-sqlite";
import type { QueueAdapter } from "@priemskiyyy/shift";

type ExpoSqliteLike = {
  openDatabaseAsync: (
    name: string,
    options: { useNewConnection: true },
    directory?: string,
  ) => Promise<SqliteDatabase>;
};

type ExpoSqliteOptions = {
  sdk: ExpoSqliteLike;
  database: { name: string; directory?: string };
};

export const expoSqlite = (options: ExpoSqliteOptions): QueueAdapter => {
  const { sdk } = options;
  const database = { ...options.database };

  return sqlite({
    kind: "expo-sqlite",
    open: () =>
      sdk.openDatabaseAsync(
        database.name,
        { useNewConnection: true },
        database.directory,
      ),
  });
};
```

It names only what it calls on the SDK, copies the options it was given, and opens nothing until Shift asks.

## Rules for every adapter

1. **The factory is cold.** Creating an adapter calls nothing. Storage opens in `queue.open`, and a scheduler registers only when `background.enable()` or `refresh()` reconciles it.
2. **Take what the application set up.** Type the SDK structurally as `<Name>Like`, naming only the members you call, and never import it at runtime. A library package imports no provider code.
3. **Prove the structural type against the real SDK.** A `<factory>.contracts.ts` file in the package asserts that the real module extends the `Like` type, so a drifting SDK fails the build. For example, `expectTypeOf<typeof SQLite>().toExtend<ExpoSqliteLike>()`, plus a negative case that the wrong shape does not.
4. **Copy options at construction.** Later mutation of the caller's object must not change a live adapter.
5. **Own only what you open.** The SQLite engine opens, owns and closes its dedicated connections. An adapter never closes a client or module that the application passed in.
6. **Keep unknown unknown.** Report `"unknown"` when the SDK cannot tell, as `netInfo` does for unmeasured reachability and a scheduler does for `registered`. Never promote it to `true` or `false`.
7. **Use the runtime, not the host.** Time, timers, randomness, identifiers and abort controllers come from `ShiftRuntime` or from the host passed to `define`.
8. **Declare peers, not dependencies.** Peer on `@priemskiyyy/shift` for the minor you were built against, and on the SDK range you tested.

## A queue adapter

A queue adapter implements `QueueAdapter` from `@priemskiyyy/shift/adapter`: a `kind`, accurate `capabilities`, and `open(request)`, which returns a `QueueSession`. The session wraps a `QueueDatabase`, and the session's commands supply every queue rule: leases, fences, receipts, ownership, deduplication, the namespace record and change hints. The adapter supplies atomic storage and nothing else.

```ts
import { QueueSession } from "@priemskiyyy/shift/adapter";
import type {
  QueueAdapter,
  QueueDatabase,
  QueueOpenRequest,
} from "@priemskiyyy/shift/adapter";

export const myQueue = (
  connect: (request: QueueOpenRequest) => Promise<QueueDatabase>,
): QueueAdapter => ({
  kind: "my-store",
  capabilities: {
    persistence: "durable",
    coordination: "database",
    changeHints: "local",
  },
  open: async (request) => QueueSession.open(await connect(request), request),
});
```

`connect` is where the real work is. A `QueueDatabase` has `facts`, `transaction`, `read` and `close`. `QueueSession.open(database, request)` ends every `open`: it creates the namespace record, or adopts new limits on a record that exists, and refuses a changed binding requirement with `INVALID_CONFIGURATION`, once, for every adapter. The session also publishes a change hint to its own observers after each commit, naming the jobs and owners the commit wrote, and re-reads the revision after a `SUBMISSION_UNKNOWN`.

- **`facts`** is a frozen `StorageFacts` record of what the storage reported about itself, such as an engine version. It surfaces as `jobs.storage.facts`, and `{}` is fine when there is nothing to report.
- **`transaction(operation)`** runs `operation` once with exclusive write admission, and rolls everything back if it throws. `operation` receives a `QueueTransaction` with `namespace`, `jobs`, `owners`, `receipts`, `slots`, `scheduler` and `control` stores. Application code never runs inside it.
- **`read(operation)`** runs `operation` against a consistent view.
- **`close()`** releases the connection.

Rules the shared tests check:

- `namespace.read()` resolves `null` when the namespace has no record yet, and `namespace.write(record)` creates the record or replaces it. The rules about what to store live in `QueueSession.open`, not in the adapter. The session reads the record at most once per transaction and writes it once, just before the commit, so an adapter sees one read and one write of it per command.
- `slots.write(slot)` creates the dedupe slot or replaces it: a migration rewrites the fingerprint of a slot that exists, so an insert that fails on a duplicate key breaks every deduplicated job across a version bump.
- `jobs.countLeases(at)` counts the running jobs whose lease outlives `at`. `jobs.candidates({ at, order, after, limit })` pages through claimable jobs, and `after` is a cursor the caller keeps in memory, so nothing about a scan is stored. It leaves out the jobs of an owner that is `paused`, and only those: a pass has to reach the jobs of a revoked owner to cancel them.
- Stored JSON comes back exactly as it went in, a repeated owner state changes nothing, and capacity and deduplication decisions hold when two sessions race.
- Declare capabilities accurately. `coordination: "database"` means separate processes coordinate through the storage, and `"process"` means they do not.

Rules the tests cannot observe from outside, so uphold them and test them in your own suite (the SQLite engine's tests show how):

- Validate stored records with the exported schemas (`jobSchema`, `namespaceSchema`, `ownerSchema`, `receiptSchema`, `slotSchema`, `intentSchema`, `controlLeaseSchema`). They own the inferred types, `StoredJob` among them.
- A commit whose outcome you cannot learn throws `new ShiftError({ code: "SUBMISSION_UNKNOWN", message })`, and `enqueue()` turns it into the `unknown` answer after trying to read the receipt. A failure you know did not commit is `QUEUE_IO`. Never fall back to ephemeral storage.
- A transaction that throws rolls back every write it made.
- Skip a row you cannot parse and count it in `candidates().unreadable`. Do not fail the scan.
- An unknown stored protocol version throws `UNSUPPORTED_VERSION` before you change anything.

`@priemskiyyy/shift/adapter` also exports `SerialQueue`, `ValueStore`, `isTerminal`, `toMilliseconds`, `withinBudget` and `ShiftError` for adapters to reuse. The smallest complete example is [`createMockQueue`](https://github.com/priemskiyyy/shift/blob/main/packages/core/src/mock/createMockQueue.ts), and the production one is [`sqlite`](https://github.com/priemskiyyy/shift/blob/main/packages/adapters/sqlite/src/sqlite.ts).

### A SQLite driver

If your storage is SQLite, do not write a queue adapter. Map the driver onto `SqliteDatabase`, one dedicated connection with one statement per call, and let `sqlite` run every command:

| Member                           | Contract                                       |
| -------------------------------- | ---------------------------------------------- |
| `execAsync(sql)`                 | Runs a statement or script.                    |
| `runAsync(sql, parameters)`      | Runs one statement and resolves `{ changes }`. |
| `getFirstAsync(sql, parameters)` | Resolves the first row, or `null`.             |
| `getAllAsync(sql, parameters)`   | Resolves every row.                            |
| `closeAsync()`                   | Closes the connection.                         |

Rows hold text, numbers and `null` only (`SqliteValue`). `opSqlite` is the second worked example: it converts op-sqlite's `execute` results into this shape and rejects any other value with `PROTOCOL`. The engine opens the connection through your `open`, owns it and closes it, so nothing else may share it.

## A scheduler adapter

A `SchedulerAdapter` has a `kind`, a `signature` string and `define(host)`. `define` installs the module-scope callback and returns `{ inspect, reconcile, dispose }`:

- `define` never registers anything and never delivers work.
- The callback hands the opportunity to `host.handle({ id, source: "native", signal, budget })` and returns its `RunReport` to the OS in the provider's own terms. Report failures through `host.diagnostic(code)`.
- `inspect()` observes the provider and writes nothing. `reconcile(intent)` registers or unregisters so the provider matches the stored `SchedulerIntent`, then inspects again.
- `signature` identifies the registration options. Shift refuses to service a callback whose stored intent was made with a different signature, until `refresh()` has taken over the new one.
- Observations are accurate: `registered: "unknown"` when the provider cannot say, `interval: null` when it does not report one, and `expiration: "native"` only when the provider really reports expiry.

`createMockScheduler` is the reference implementation. [`expoBackgroundTask`](https://github.com/priemskiyyy/shift/blob/main/packages/adapters/expo-background-task/src/expoBackgroundTask.ts) shows an SDK-backed one, including how it keeps one live host per native registration.

## A network provider

`NetworkProvider` is two functions: `read()` resolves a `NetworkEvidence`, `{ online, unmetered }` with each field `true`, `false` or `"unknown"`, and `subscribe(listener)` returns an unsubscribe. Shift reads before every claim of a gated job, bounded to one second, so keep `read` cheap and never throw for an unknown state. Return it. A task runs only when the field it needs is exactly `true`, so report `unmetered: true` only on a connection that is also online. The real adapter, [`netInfo`](https://github.com/priemskiyyy/shift/blob/main/packages/adapters/netinfo/src/netInfo.ts), is a handful of lines over a structural `NetInfoLike`.

Any module can be the source. This is a provider over `expo-network`, for an Expo app that has it and not NetInfo. The module reports a path and no metering, so `unmetered` is always `"unknown"`. Android answers `NONE` only without an active network and validates the one it reports. iOS copies its path into `isInternetReachable`, and answers the same `NONE` when a one-shot read times out, so a read there is never offline. The provider has not run on a device:

```ts
import type { NetworkEvidence, NetworkProvider } from "@priemskiyyy/shift";

type ExpoNetworkLike = {
  getNetworkStateAsync: () => Promise<{
    type?: string;
    isConnected?: boolean;
    isInternetReachable?: boolean;
  }>;
  addNetworkStateListener: (listener: () => void) => { remove: () => void };
};

export const expoNetwork = (
  sdk: ExpoNetworkLike,
  platform: string,
): NetworkProvider => ({
  read: async (): Promise<NetworkEvidence> => {
    const { type, isConnected, isInternetReachable } =
      await sdk.getNetworkStateAsync();

    if (isConnected !== true) {
      if (platform === "android" && type === "NONE") {
        return { online: false, unmetered: false };
      }

      return { online: "unknown", unmetered: "unknown" };
    }

    if (platform === "android" && isInternetReachable !== true) {
      return { online: "unknown", unmetered: "unknown" };
    }

    return { online: true, unmetered: "unknown" };
  },
  subscribe: (listener) => {
    const subscription = sdk.addNetworkStateListener(() => listener());

    return () => subscription.remove();
  },
});
```

Pass it `import * as Network from "expo-network"` and `Platform.OS`. On iOS a connected path is all it can say, which is what `netInfo` does with `reachability: "ignore"`.

A provider is a plain object, so changing what one says is a wrapper. NetInfo cannot tell an iOS Wi-Fi network that is metered from one that is not, so `netInfo` reports `unmetered: "unknown"` there. An app that accepts "not cellular" as enough says so itself:

```ts
import type { NetworkProvider } from "@priemskiyyy/shift";

export const unmeteredWhenOnline = (
  base: NetworkProvider,
): NetworkProvider => ({
  ...base,
  read: async () => {
    const evidence = await base.read();

    if (evidence.unmetered !== "unknown") {
      return evidence;
    }

    return { ...evidence, unmetered: evidence.online };
  },
});
```

`testNetworkProvider` from `@priemskiyyy/shift/testing` checks the rest through your own `test` function. `create` returns the provider over a fake source, a `change` that makes the fake notify its listeners, and a `listeners` count. It checks that creating the provider subscribes to nothing, that `read` answers `true`, `false` or `"unknown"` for both fields and leaves no listener behind, that a change reaches every subscriber, and that an unsubscribe removes its own listener, once or twice, and no other.

```ts
import { test } from "vitest";
import type { NetworkProvider } from "@priemskiyyy/shift";
import { testNetworkProvider } from "@priemskiyyy/shift/testing";

testNetworkProvider({
  test,
  create: () => {
    const listeners = new Set<() => void>();

    const provider: NetworkProvider = {
      read: async () => ({ online: true, unmetered: "unknown" }),
      subscribe: (listener) => {
        listeners.add(listener);

        return () => {
          listeners.delete(listener);
        };
      },
    };

    return {
      provider,
      change: () => {
        for (const listener of [...listeners]) {
          listener();
        }
      },
      listeners: () => listeners.size,
    };
  },
});
```

## A runtime

`ShiftRuntime` is the only place Shift touches the host: the application state, both clocks, timers, randomness, identifiers, abort controllers and a turn of the event loop. `reactNativeRuntime` fills it for React Native, and `createMockRuntime` from `@priemskiyyy/shift/mock` is a complete one with a manual clock. A runtime is a plain object, so to change one member, spread it and override. The two application-state members belong together: this one keeps foreground work from starting while the user has paused syncing, and tells Shift when the switch changes.

```ts
import * as Crypto from "expo-crypto";
import { AppState } from "react-native";
import type { ObservableValue, ShiftRuntime } from "@priemskiyyy/shift";
import { reactNativeRuntime } from "@priemskiyyy/shift-react-native";

declare const syncPaused: ObservableValue<boolean>;

const base = reactNativeRuntime({
  appState: AppState,
  randomUUID: Crypto.randomUUID,
});

export const runtime: ShiftRuntime = {
  ...base,
  appState: () => {
    if (syncPaused.get()) {
      return "inactive";
    }

    return base.appState();
  },
  subscribeAppState: (listener) => {
    const stopApp = base.subscribeAppState(listener);
    const stopSwitch = syncPaused.subscribe(listener);

    return () => {
      stopApp();
      stopSwitch();
    };
  },
};
```

Anything other than `"active"` stops foreground admission, and `"unknown"` is the answer when the host cannot tell. Native opportunities are not affected, because the scheduler grants those.

## The conformance suite

`testQueueAdapter` from `@priemskiyyy/shift/testing` registers the checks through your own `test` function. `create` returns two sessions opened over the same storage, so the checks can race them, and a `dispose`. `createSubmission` from the same entry builds the protocol fixtures it uses, and is exported for your own tests.

```ts
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vitest";
import { sqlite } from "@priemskiyyy/shift-sqlite";
import { openNodeSqlite } from "@priemskiyyy/shift-sqlite/testing";
import { testQueueAdapter } from "@priemskiyyy/shift/testing";

const request = {
  namespace: "test",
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
    const directory = await mkdtemp(join(tmpdir(), "queue-"));
    const path = join(directory, "queue.db");

    const queue = sqlite({
      kind: "node-sqlite",
      open: () => openNodeSqlite(path),
    });

    const first = await queue.open(request);
    const second = await queue.open(request);

    return {
      first,
      second,
      dispose: async () => {
        await first.close();
        await second.close();
        await rm(directory, { recursive: true, force: true });
      },
    };
  },
});
```

`openNodeSqlite` opens a real `node:sqlite` database inside a worker thread, so two connections behave like two native connections. It exists for conformance tests, and Node must provide `node:sqlite`.

The suite checks that concurrent submissions recover one committed identity, that queries return either creation order and page with the sequence cursor, that a changed request conflicts without changing its job, and that independent sessions cannot both claim one revision.

It also checks that a stale execution cannot checkpoint or settle a replacement, that committed cancellation wins a late success, that pause and resume never restore an old execution's authority, that `join-pending` releases its slot at the first claim, and that the namespace concurrency limit holds atomically.

Further checks cover expired starts, crash-loop quarantine, checkpoint progress, active deduplication, migration revision comparison, obsolete scheduler generations, control lease ownership, pruning with receipts, fairness, and a scan that resumes after its cursor. Run it with the same `test` function your other tests use.

The queue adapters in this repository run the suite as follows: the SQLite engine against real `node:sqlite` connections in WAL mode and in DELETE mode (each selected by reporting a SQLite version, so the result does not depend on the Node build), and `opSqlite` through a module shaped like op-sqlite over real `node:sqlite`. The Expo SQLite adapter is a mapping over the same engine and has its own mapping test. No suite replaces a run on a device: see [verification](verification.md).
