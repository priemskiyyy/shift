---
description: "Find out why a Shift job did not run, failed or was quarantined, why background work does not arrive and why storage will not open, using explanations, diagnostics and the codes stored on jobs."
---

# Troubleshooting

Shift answers instead of throwing, so most problems show up as data. Read it in this order:

<!-- snippet: fragment -->

```ts
const view = await queued.job.read(); // the job: state, counts, error
const why = await queued.job.explain(); // why it is or is not eligible
const events = jobs.diagnostics.get(); // absorbed conditions, last 100
const storage = jobs.storage; // the engine that opened, once ready
const scheduling = jobs.background.status.get(); // native intent and observation
```

None of these starts work or changes anything. `explain()` and the diagnostics are observations, and either can be stale by the time you read it. The codes are listed in [errors](errors.md).

## A job did not run

Enqueueing stores a job. It runs only when something grants an opportunity: `start()`, `run()` or a native callback. Without one, the job waits. If one exists and the job still waits, `explain()` names the reason in `blockers`:

| Blocker                                                        | Meaning and fix                                                                                                                                                    |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `foreground` (`inactive`, `stopped`)                           | No foreground demand, or the application is not active. Call `start()` and check `appState`.                                                                       |
| `network` (`preflight-required`)                               | Reach has to say at claim time that the network is what the task needs. What is unknown keeps it queued: see [Expo setup](expo.md#network-evidence).               |
| `owner` (`missing`, `paused`, `revoked`)                       | The owner generation was never activated, is paused or was revoked: see [ownership](ownership.md#generations).                                                     |
| `installation` (`unverified`)                                  | The Shift requires an installation binding and `installation.verify()` has not run.                                                                                |
| `task` (`unavailable`, `future-version`, `migration-required`) | The registry has no such task, the stored version is newer than the code, or no migration reaches the stored version: see [tasks](tasks.md#identity-and-versions). |
| `timing` (`delayed`, `expired`)                                | The job's `delay` or `notBefore` has not arrived, or its `expires` time has passed.                                                                                |
| `capacity` (`namespace`, `physical`)                           | `limits.concurrency` jobs are running, or a handler in this process ignored its signal and still holds a slot.                                                     |
| `lifecycle`                                                    | The job is terminal, quarantined, running under a valid lease, or its lease expired and the next opportunity will recover it.                                      |
| `scheduler`                                                    | Native scheduling is disabled, its registration is missing, or the provider is unobserved or unavailable: see [below](#background-work-does-not-arrive).           |

An empty `blockers` list means nothing known stands in the way, and the next opportunity can claim the job.

## A job failed

A job in the `failed` state carries `error: { code, category, occurred }`. Shift stores no message from the handler's error, because messages can hold payload data. The code says which kind of failure it was:

| Code           | Meaning                                                                      |
| -------------- | ---------------------------------------------------------------------------- |
| `TASK_FAILED`  | The handler threw and no retries were left, or it threw `PermanentJobError`. |
| `TASK_TIMEOUT` | The handler outlasted its soft `timeout` with no retries left.               |

To learn why, log inside the handler and rethrow, so the failure keeps its retry behavior:

<!-- snippet: fragment -->

```ts
run: async (input) => {
  try {
    await send(input);
  } catch (error) {
    console.error("send failed", error);

    throw error;
  }
},
```

If the job failed on its first error, check `retry`. `maxRetries` defaults to 0, and a task without a retry policy fails once: see [failures and retries](tasks.md#failures-and-retries). A failed job is final. Enqueue again, with a new request id, to try the work once more.

## A job is quarantined

A quarantined job is kept for review and never retried automatically, except one a migration or a changed schema turned away (`MIGRATION_FAILED`, `INVALID_INPUT`): the first opportunity after the Shift is constructed migrates it again with the code then running. It carries the same `error` shape, and its code says what to repair:

| Code                 | Cause                                                                          | Repair                                                                                                                                            |
| -------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `INVALID_INPUT`      | The stored input fails the task's schema.                                      | A schema changed without a new `version`. Bump it and add a migration; the next start converts the job.                                           |
| `INVALID_OUTPUT`     | The handler's return value failed the `output` schema.                         | Fix the handler or the schema. Cancel the job and enqueue it again.                                                                               |
| `INVALID_CHECKPOINT` | A checkpoint was not persistable JSON or failed its schema.                    | Fix what the handler saves. An `INVALID_CHECKPOINT` diagnostic is emitted when it happens.                                                        |
| `MIGRATION_FAILED`   | A migration chain was incomplete, threw, or produced input the schema rejects. | Add the missing step or fix the migration: see [tasks](tasks.md#identity-and-versions).                                                           |
| `NO_PROGRESS`        | Three consecutive stalls without a new checkpoint.                             | Find what crashes the process or outlasts the budget, and save a checkpoint after each unit of work: see [interruptions](tasks.md#interruptions). |
| `OWNER_REQUIRED`     | The task declares `owned: true` now, but the job was enqueued before it did.   | A stored job never gains an owner. Cancel it and enqueue the work again with an owner handle.                                                     |

A quarantined job still counts toward `limits.capacity`. Clear it with `job.cancel()`. Its request id still identifies it, so enqueue the work again with a new request id once the cause is fixed. When its payload is incompatible its view hides the stored `input`, so enqueue again from data your application still holds.

## `enqueue()` answered `unknown`

A commit acknowledgement was lost, so the job may or may not be stored. Enqueue again with the same input and the request id from the answer: the original job is returned if it committed, and the work is submitted once if it did not. See [the three answers](tasks.md#the-three-answers).

## `enqueue()` was rejected

Read `error.code`. `CAPACITY` means the queue holds `limits.capacity` non-terminal jobs, quarantined ones and unreadable rows included. Cancel what you no longer need, or let jobs settle. `SUBMISSION_CONFLICT` and `DEDUPE_CONFLICT` mean the request id or dedupe key already refers to something different. The owner codes mean the owner generation does not accept work. See [errors](errors.md#codes) for every code and whether it is worth retrying.

## Background work does not arrive

Check these in order:

1. `jobs.background.define()` runs at module scope, synchronously, from the application's entry point: see [Expo setup](expo.md#the-entry-module).
2. `background.status.get()` is not `unconfigured` (no scheduler adapter) or `uninitialized` (nothing has reconciled yet). Call `refresh()` on startup, and `enable()` from an explicit setting.
3. The status is `ready`, and `observed.registered` is `true`. `"unknown"` means the provider could not say, and `issues` lists what the provider reported.
4. The build is a development build or a production-like device build, not Expo Go.
5. The job passes its gates. A task with `constraints.network` stays queued while the internet is `unknown`, and on a cold iOS wake it is, unless `netInfo` from `@priemskiyyy/reach-netinfo` gets `internet: "ignore"`: see [Expo setup](expo.md#network-evidence).

`registered: true` is a fact about the task registration, never a delivery promise. The operating system decides when to wake the app, and it may not. Android does not run the task while the app is in the foreground. On iOS the wait begins again at every launch, so an app that is opened more often than its `interval` may never be woken: see [the scheduler](expo.md#the-backgroundtask-scheduler). A debug trigger proves the transport only. See [native scheduling](lifecycle.md#native-scheduling).

## Storage will not open

`jobs.status.get()` becomes `{ status: "error", error }`, and `await jobs.ready()` rejects with the same `ShiftError`, which names the cause:

| Code                    | Cause                                                                                                                                                    |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `UNSUPPORTED_VERSION`   | The database uses a newer queue protocol, or it is a WAL database on a SQLite engine without the WAL reset fix. See [durability](storage.md#durability). |
| `UNAVAILABLE`           | SQLite did not apply a required setting, or the database is in memory. Give it a file.                                                                   |
| `INVALID_CONFIGURATION` | The namespace was created with a different answer to whether an `installation` binding is required. Use a new namespace to change it.                    |
| `QUEUE_IO`              | The driver failed to open or a wake found the database locked past the five second open budget. Usually worth retrying.                                  |

Switching adapters, for example from `expo-sqlite` to `op-sqlite`, opens a different file by default, so the old jobs appear to be gone: see [choosing a SQLite adapter](storage.md#choosing-a-sqlite-adapter). `jobs.storage.facts` reports the SQLite `version`, its `source` id, the `journal` and the `synchronous` level the engine actually loaded.
