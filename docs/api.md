---
description: "Reference for every public export of Shift's packages: entry points, the Shift class, task, handles, result and view types, and the adapter contracts."
---

# API reference

```ts
import { Shift, task, ShiftError } from "@priemskiyyy/shift";
import type { EnqueueResult, JobView, RunReport } from "@priemskiyyy/shift";
```

Every package is ESM only, side-effect free and typed. Each `exports` entry lists `types`, `import` and `default`.

## Entry points

| Import                       | Exports                                                                                                                                                           |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@priemskiyyy/shift`         | `Shift`, `task`, `ShiftError`, `PermanentJobError`, `RetryableJobError`, and the public types.                                                                    |
| `@priemskiyyy/shift/mock`    | `createMockRuntime`, `createMockScheduler`, `createMockQueue`, `accepted`, and the `MockRuntime` and `CreateMockRuntimeOptions` types. See [testing](testing.md). |
| `@priemskiyyy/shift/testing` | `testQueueAdapter`, `testNetworkProvider`, `createSubmission`, and the `NetworkProviderHarness` type. See [writing an adapter](writing-an-adapter.md).            |
| `@priemskiyyy/shift/adapter` | The storage protocol for queue adapter authors: `QueueSession`, `SerialQueue`, `ValueStore`, the persisted schemas, helpers and protocol types.                   |

## Shift

`new Shift(options)` is cold: it opens nothing. Its type follows the registry.

| Option         | Type                             | Meaning                                                                                                                                                                                           |
| -------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `namespace`    | `string`                         | 1 to 200 characters. Names the queue inside storage.                                                                                                                                              |
| `tasks`        | `Record<string, TaskDefinition>` | The registry. Each key is a task's identity.                                                                                                                                                      |
| `runtime`      | `ShiftRuntime`                   | Clocks, timers, randomness, identifiers, abort controllers and `AppState`.                                                                                                                        |
| `queue`        | `QueueAdapter`                   | Storage.                                                                                                                                                                                          |
| `scheduler`    | `SchedulerAdapter`               | Optional native callback transport.                                                                                                                                                               |
| `network`      | `NetworkProvider`                | Optional network evidence for `constraints.network`.                                                                                                                                              |
| `limits`       | `{ concurrency?, capacity? }`    | Running jobs at once, 1 to 100, default 1. Non-terminal jobs, 1 to 1,000,000, default 10,000. Stored with the namespace: the last Shift to open it sets them, so pass the same limits everywhere. |
| `retention`    | `{ payload: Duration }`          | Prune the payload of jobs settled longer ago than this, at each `start()`. Off by default.                                                                                                        |
| `installation` | `{ identity: string \| null }`   | Require a verified installation binding before claims. `null` waits for `installation.verify()`. Omit it to require none.                                                                         |

| Member                              | Returns                       | Does                                                                                                                                                                                                |
| ----------------------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `task(name)`                        | `TaskHandle`                  | The handle for a registered task. Throws `INVALID_CONFIGURATION`, naming the task, for an unknown name.                                                                                             |
| `job(id)`                           | `JobHandle`                   | A handle for any job id, typed as the registry's union.                                                                                                                                             |
| `query(options?)`                   | `QueryHandle`                 | A bounded live page of jobs.                                                                                                                                                                        |
| `ready()`                           | `Promise<void>`               | Opens storage.                                                                                                                                                                                      |
| `start()`                           | `Promise<void>`               | Opens storage and permits foreground execution while the app is active.                                                                                                                             |
| `stop()`                            | `Promise<void>`               | Withdraws foreground demand and aborts foreground scopes.                                                                                                                                           |
| `run({ budget?, signal? })`         | `Promise<RunReport>`          | One bounded foreground opportunity. Budget 3 to 60 seconds, default 20.                                                                                                                             |
| `prune({ before, limit? })`         | `Promise<{ pruned: number }>` | Removes payloads of succeeded, failed, cancelled and expired jobs settled at or before `before`, in epoch milliseconds. `limit` defaults to 50, at most 200: call again until `pruned` is below it. |
| `installation.verify({ identity })` | `Promise<void>`               | Binds the queue to an installation identity.                                                                                                                                                        |
| `dispose()`                         | `Promise<void>`               | Closes admission, ends local opportunities and closes storage. Idempotent.                                                                                                                          |
| `owners`                            | `OwnerRegistry`               | `get({ key, generation })` and `activate({ key, generation })`.                                                                                                                                     |
| `background`                        | `BackgroundController`        | `define()`, `enable()`, `disable()`, `refresh()`, `inspect()` and `status`.                                                                                                                         |
| `diagnostics`                       | `Diagnostics`                 | `get()`, `subscribe()` and `events.subscribe()`.                                                                                                                                                    |
| `status`                            | `{ get, subscribe }`          | A `StorageStatus`: `uninitialized`, `opening`, `ready`, `error` with the `ShiftError` that kept storage closed, or `disposed`.                                                                      |
| `storage`                           | `StorageReport`               | `{ kind, capabilities, facts }`: the storage adapter and what it reported. `facts` is `null` until storage opens.                                                                                   |

## task

`task(options)` returns a `TaskDefinition`. See [tasks](tasks.md) for behavior.

| Option        | Type                                                 | Default           |
| ------------- | ---------------------------------------------------- | ----------------- |
| `version`     | `number`                                             | `1`               |
| `input`       | Standard Schema                                      | No input.         |
| `output`      | Standard Schema                                      | No output.        |
| `checkpoint`  | Standard Schema                                      | No checkpoint.    |
| `owned`       | `true`                                               | Not owner-scoped. |
| `retry`       | `{ maxRetries, backoff?: { initial, max, jitter } }` | No retry.         |
| `constraints` | `{ network: "online" \| "unmetered" }`               | None.             |
| `timeout`     | `Duration`                                           | None. Soft.       |
| `migrations`  | `Record<number, Migration>`                          | None.             |
| `run`         | `(input, context) => result`                         | Required.         |

Any error retries while `retry.maxRetries` leaves retries. `PermanentJobError(message)` is final. `RetryableJobError(message, retryAfter?)` sets the earliest time a retry may start. An `owned: true` task receives `context.owner`. Owner and dedupe keys are arrays of strings, numbers, booleans and `null`, which Shift encodes for you. A request id and an effect key are strings of 1 to 1,024 characters.

## Handles

| Handle        | Members                                                                                                                                     |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `TaskHandle`  | `id`, `enqueue(input?, options?)`, `job(id)`, `query(options?)`.                                                                            |
| `JobHandle`   | `id`, `get()`, `read()`, `subscribe(listener)`, `explain()`, `cancel({ reason? })`, `wait({ signal?, timeout? })` resolving a `WaitResult`. |
| `QueryHandle` | `get()`, `read()`, `subscribe(listener)`.                                                                                                   |
| `OwnerHandle` | `key`, `generation`, `get()`, `read()`, `subscribe(listener)`, `pause()`, `resume()`, `revoke()`.                                           |

`get()` is synchronous and returns an `Observed` snapshot. `read()` loads a fresh one. See [lifecycle](lifecycle.md#observation).

## Types

| Type                                                                                                                                                          | Shape                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `EnqueueResult`                                                                                                                                               | `{ status: "accepted", job } \| { status: "rejected", error: ShiftError } \| { status: "unknown", request: { id } }`                                                                                                                                                                         |
| `WaitResult<Value>`                                                                                                                                           | What `wait()` resolves with: an `Observed` that is `ready`, `missing` or `error`. It is never `uninitialized`, `loading` or `disposed`.                                                                                                                                                      |
| `Observed<Value>`                                                                                                                                             | `uninitialized`, `loading`, `ready` with `value`, `missing`, `error` with `error` and `previous`, `disposed` with `previous`.                                                                                                                                                                |
| `JobView`                                                                                                                                                     | A job's identity, `state`, `counts`, `timestamps`, `owner`, `effect`, `progress`, and a `payload` of `available`, `pruned` or `incompatible`. `input`, `checkpoint` and `output` are `null` unless the payload is `available`, and a failed or quarantined job keeps its `error` either way. |
| `SettledJobView`                                                                                                                                              | The views `wait()` can resolve with when `ready`: a succeeded, failed, cancelled, expired or quarantined job, or one whose payload is `incompatible`.                                                                                                                                        |
| `StorageStatus`                                                                                                                                               | What `jobs.status` holds: `{ status: "uninitialized" \| "opening" \| "ready" \| "disposed" }` or `{ status: "error", error: ShiftError }`.                                                                                                                                                   |
| `JobPage`                                                                                                                                                     | `{ items: JobView[], next: number \| null }`                                                                                                                                                                                                                                                 |
| `JobQueryOptions`                                                                                                                                             | `task?`, `owner?` (a `TaskOwner`), `states?`, `after?`, `limit?` (default 50, at most 200), `order?` (`"newest"` or `"oldest"`).                                                                                                                                                             |
| `JobExplanation`, `JobBlocker`                                                                                                                                | `missing`, or `ready` with `blockers`, `eligibility`, `execution`, `scheduling`, `storage` and `caveats`. A blocker names a `kind` (`task`, `owner`, `installation`, `lifecycle` and the like) and a `reason`.                                                                               |
| `RunReport`                                                                                                                                                   | `started`, `succeeded`, `failed`, `yielded`, `deferred`, `interrupted`, `quarantined`, `stale`, `infrastructure`, `remaining`.                                                                                                                                                               |
| `BackgroundReport`                                                                                                                                            | `unconfigured` (no scheduler adapter), `uninitialized`, `ready` with `desired` and `observed`, or `disposed`.                                                                                                                                                                                |
| `DiagnosticEvent`                                                                                                                                             | `{ sequence, code: DiagnosticCode, at }`                                                                                                                                                                                                                                                     |
| `ShiftErrorCode`, `DiagnosticCode`, `ShiftErrorOptions`                                                                                                       | The unions documented in [errors](errors.md), and the `{ code, message, cause? }` a `ShiftError` is built from.                                                                                                                                                                              |
| `Duration`                                                                                                                                                    | Units that add up: `milliseconds`, `seconds`, `minutes`, `hours` and `days`.                                                                                                                                                                                                                 |
| `TaskContext`, `TaskOwner`                                                                                                                                    | The handler context, and the `{ key, generation }` of `context.owner`: see [tasks](tasks.md#the-handler-context).                                                                                                                                                                            |
| `TaskOptions`, `RetryPolicy`, `Migration`, `TaskDefinition`, `TaskHandle`, `TaskContinuation`                                                                 | Task authoring types.                                                                                                                                                                                                                                                                        |
| `ShiftRuntime`, `NetworkProvider`, `SchedulerAdapter`, `SchedulerHost`, `SchedulerDefinition`, `SchedulerObservation`, `ExecutionOpportunity`, `QueueAdapter` | Adapter contracts.                                                                                                                                                                                                                                                                           |
| `ShiftOptions`, `Priority`, `OwnerView`, `JobProgress`, `JobState`                                                                                            | The constructor options, the `-5` to `5` priority range, what an owner handle observes, and a job's progress and state.                                                                                                                                                                      |
| `JsonValue`, `JsonInput`                                                                                                                                      | Stored JSON, and the looser JSON a schema may accept: a property set to `undefined` is dropped, as `JSON.stringify` does.                                                                                                                                                                    |
| `StorageReport`, `StorageFacts`                                                                                                                               | What `jobs.storage` returns. `StorageFacts` is `Record<string, string \| number \| boolean>`.                                                                                                                                                                                                |
| `StandardSchema`, `ObservableValue`                                                                                                                           | The schema contract that tasks accept, and the `{ get, subscribe }` shape that `useObservable` takes.                                                                                                                                                                                        |
| `NetworkEvidence`                                                                                                                                             | What `NetworkProvider.read` resolves: `{ online, unmetered }`, each `true`, `false` or `"unknown"`.                                                                                                                                                                                          |

## Other packages

| Package                                   | Exports                                                                                                                                                                           |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@priemskiyyy/shift-react`                | `ShiftProvider`, `useShift`, `useJob`, `useJobs`, `useShiftStatus`, `useObservable`, and the `Register`, `RegisteredShift` and `ShiftProviderProps` types. See [react](react.md). |
| `@priemskiyyy/shift-devtools`             | `devtools`, and the `DevtoolsSnapshot`, `DevtoolsJob` and `DevtoolsSource` types. See [devtools](devtools.md).                                                                    |
| `@priemskiyyy/shift-sqlite`               | `sqlite`, the `SqliteDatabase`, `SqliteOptions`, `SqliteRow` and `SqliteValue` types, and `openNodeSqlite` from `/testing`. See [storage](storage.md).                            |
| `@priemskiyyy/shift-expo-sqlite`          | `expoSqlite`, and the `ExpoSqliteLike` and `ExpoSqliteOptions` types.                                                                                                             |
| `@priemskiyyy/shift-op-sqlite`            | `opSqlite`, and the `OpSqliteLike`, `OpSqliteDatabase`, `OpSqliteOptions` and `OpSqliteScalar` types.                                                                             |
| `@priemskiyyy/shift-expo-background-task` | `expoBackgroundTask`, and the `ExpoBackgroundTaskLike`, `ExpoTaskManagerLike`, `ExpoTaskEventLike` and `ExpoBackgroundTaskOptions` types. See [Expo setup](expo.md).              |
| `@priemskiyyy/shift-react-native`         | `reactNativeRuntime`, and the `AppStateLike` and `ReactNativeRuntimeOptions` types.                                                                                               |
| `@priemskiyyy/shift-netinfo`              | `netInfo`, and the `NetInfoLike`, `NetInfoStateLike` and `NetInfoOptions` types. See [Expo setup](expo.md#network-evidence).                                                      |
