---
description: "What each Shift operation opens and runs, how foreground and native opportunities are granted, and how handles, queries, explanations and diagnostics observe jobs without starting work."
---

# Lifecycle and observation

```ts
import { z } from "zod";
import { Shift, task } from "@priemskiyyy/shift";
import { createMockQueue, createMockRuntime } from "@priemskiyyy/shift/mock";

const jobs = new Shift({
  namespace: "lifecycle",
  runtime: createMockRuntime(),
  queue: createMockQueue(),
  tasks: { work: task({ input: z.string(), run: () => {} }) },
});

const queued = await jobs.task("work").enqueue("a"); // stored, nothing ran

await jobs.start(); // handlers may run while the app is active
await jobs.stop(); // no new foreground work
await jobs.dispose(); // release local resources
```

| Operation                                                 | Opens storage        | Runs handlers                                       | Changes scheduling intent |
| --------------------------------------------------------- | -------------------- | --------------------------------------------------- | ------------------------- |
| Constructor, `task()`, `job()`, `query()`, `get()`        | No                   | No                                                  | No                        |
| `ready()`, `read()`, `subscribe()`, `wait()`, `explain()` | If not yet open      | No                                                  | No                        |
| `enqueue()`                                               | Yes                  | After `start()`, accepting a job triggers a pass    | No                        |
| `cancel()`, `prune()`, `owners.*`                         | Yes                  | No                                                  | No                        |
| `background.define()`                                     | No                   | No                                                  | No                        |
| `background.enable()`, `disable()`                        | Yes                  | No                                                  | Yes                       |
| `background.refresh()`, `inspect()`                       | Yes                  | No                                                  | No                        |
| `start()`                                                 | Yes                  | While the application is active                     | No                        |
| `run()`                                                   | Yes                  | One bounded foreground opportunity                  | No                        |
| `stop()`                                                  | No                   | Ends foreground demand and aborts foreground scopes | No                        |
| `dispose()`                                               | Closes local storage | Ends every local opportunity                        | No                        |

Only `start()` and `run()` can invoke a handler, and a native callback can when the operating system delivers one. Construction, enqueueing, reading and observing never create execution demand.

## Opportunities

An opportunity is a bounded chance to execute. Each one recovers jobs whose lease expired, then claims eligible jobs in priority order until its budget is nearly spent. Every eighth claim picks the oldest eligible job instead, so low priorities are not starved.

A job that others left too little time begins the next opportunity, ahead of the priority order. An urgent job can therefore wait for such a run although its own priority is higher, up to the budget of one opportunity, 20 seconds by default, or longer when several jobs were cut short at once. When such a job and the oldest one are both due, they take turns. Shift remembers these jobs in memory only, so a new process starts with the priority order.

One opportunity looks at up to 1,000 jobs, and after every eighth claim it begins at the front again. Jobs that cannot run now, such as gated jobs of an offline phone, take their part of that each time. With 200 of them in front, an opportunity runs about 20 of the jobs behind them, and with 1,000 at most eight and sometimes none. The rest follows in later opportunities. This also holds for the jobs of an owner who comes back. A higher `priority` for the work that needs no network about doubles it while a few hundred others wait.

When handlers that ignored their `signal` still hold every slot, an opportunity ends at once and does not wait for them.

`run({ budget, signal })` grants one foreground opportunity and resolves with a `RunReport`: how many jobs `started`, `succeeded`, `failed`, `yielded`, `deferred`, `interrupted`, `quarantined` or went `stale`, how many `infrastructure` failures occurred, and how many non-terminal jobs `remaining`. `failed` counts every failed attempt, including one that will be retried. `quarantined` leaves out jobs a migration quarantined. `remaining` counts queued, blocked, running and quarantined jobs, and is `null` when the opportunity ended before it could count. The report comes back as soon as the opportunity ends, so a run that was cut short then is in `started` and in no other count: its job is requeued a moment later. The budget is 3 to 60 seconds and defaults to 20, and anything else throws `INVALID_CONFIGURATION`. A disposed Shift throws `DISPOSED`.

`run()` is a foreground opportunity, so it needs the application to be active: while the runtime reports `background`, `inactive` or `unknown`, it starts nothing and answers with zeros and a `remaining` of `null`. If storage fails while recovering or scanning, `run()` rejects with the `ShiftError`. A storage call that never answers is not a failure that Shift can see: the opportunity ends with its budget, and its report has a `remaining` of `null`. A native callback answers with zeros in the same way until `background.enable()` has stored an intent, and after an update with other registration options until `background.refresh()` has taken them over, so zeros from a callback mean "refused", not "nothing to do": read `jobs.background.status` to tell them apart.

`start()` makes foreground execution a standing request. While the application's `appState()` is `active`, Shift runs a pass whenever a job is accepted, the application returns to the foreground, network evidence changes, and once per second. When the application becomes `inactive`, `background` or `unknown`, admission stops and running foreground scopes abort. On iOS `inactive` also covers a system dialog, the app switcher and Control Center: a job running then is requeued without counting a stall, and continues from its checkpoint when the application is active again. `stop()` withdraws the request.

Timing constants worth knowing:

- A lease lasts 60 seconds and is renewed every 15 seconds while the handler runs.
- Claims stop two seconds before the opportunity's deadline, leaving time for durable cleanup.
- Handler timeouts are soft. JavaScript cannot terminate a handler, so one that ignores its signal keeps its in-process slot until its promise settles, and a `PHYSICAL_EXECUTION_UNRESOLVED` diagnostic is emitted.
- `dispose()` closes admission at once and allows two seconds for storage to close. A connection that opens late is still closed when it arrives, and a native call that never returns is not waited for.

## Native scheduling

A native callback is an opportunity the operating system grants, independent of the foreground. It needs a `scheduler` adapter such as [`expoBackgroundTask`](expo.md).

<!-- snippet: fragment -->

```ts
jobs.background.define(); // at the application entry point, synchronously
await jobs.background.enable(); // from an explicit user setting
```

- `define()` installs the module-scope callback. It opens no storage, registers nothing and is idempotent for one live Shift. Another live host for the same native registration is an error. It throws `UNAVAILABLE` when no scheduler is configured.
- `enable()` and `disable()` commit durable scheduling intent first, then reconcile native registration. The intent survives restarts, and `dispose()` releases only local host ownership.
- `refresh()` reconciles registration with the stored intent, and takes over registration options that an update changed. Call it on startup after `define()`, when settings change and when the user returns from system settings. `inspect()` reads facts and never repairs registration.
- Reconciliation runs under a short control lease, outside database transactions, and checks for changed intent afterwards. It retries up to three times within five seconds. Later refreshes repair remaining drift, and the queue's own admission checks stay authoritative.
- A callback reads the stored intent first. If scheduling is disabled, or the intent names another adapter or a different signature, the callback services nothing and returns an empty report.
- An application update that changes a registration option, such as `interval`, changes the signature. The next `refresh()` stores the new one and registers again when the intent is enabled and names the same adapter. Until then wakes service nothing, so call `refresh()` on every launch. It never enables what `disable()` turned off, and an intent of another adapter waits for `enable()` with `REGISTRATION_NOT_APPLIED` in `observed.issues`.
- A callback gives storage five seconds to open. A slower open fails the callback with `QUEUE_IO` instead of reporting finished work, so the operating system may try again.
- When the scheduler says that the time of a callback is over, the signal of the running handler is aborted and the job goes back to the queue. The callback reports after that is stored, or after two seconds if the storage does not answer.
- Without a scheduler adapter, `define()` throws `UNAVAILABLE` and `enable()` and `disable()` reject with it. `refresh()` and `inspect()` open storage and resolve with the `unconfigured` status.

`jobs.background.status.get()` returns `{ status: "unconfigured" }` when no scheduler adapter was given, and `{ status: "uninitialized" }` until one of those calls ran, then `{ status: "ready", desired, observed }`: the durable intent beside the independently inspected native facts (`availability`, `registered`, `interval`, `expiration`, `issues`). An unavailable provider never deletes accepted jobs or the intent. No exact delivery time is known or promised, and `registered: true` is a fact about the task registration, not a promise: iOS swallows scheduling errors in native code, Android does not run the task while the app is in the foreground, and both need a network connection to wake the app. With the Expo adapter `expiration` is `"native"` on iOS with Expo SDK 58, and `"soft-only"` on Android and with SDK 57, which never hands the expiration over.

## Restarts and recovery

Nothing starts by itself after a launch. Call `start()` (or `run()`) on every launch, and `background.refresh()` if you use a scheduler. A job whose process died while it ran is `running` until its 60 second lease expires, then the next opportunity recovers it, requeues it and counts it as a stall, which is why three crashes without a saved checkpoint quarantine it. A graceful `dispose()` interrupts the same job cleanly and requeues it, eligible again one second later.

## Network evidence

`network` is a `Reach` from `@priemskiyyy/reach`, or anything of the shape `ReachLike`. A task with `constraints.network` runs only when Reach says exactly what it needs: see [the table](expo.md#network-evidence). What is unknown keeps the job queued.

Shift reads the state of Reach before every claim of a gated job. It asks the source itself, with `reach.refresh()`, only if the connection is not known yet, as after a cold wake, and at most once in an opportunity. Both are bounded to one second. A source that does not answer in that time, or that fails, emits `CONDITION_UNAVAILABLE`, and the opportunity goes on with the jobs that need no network. While `start()` is in effect, a change of the network makes Shift look again.

## Observation

Every job, query and owner handle offers the same passive trio: `get()` returns the current snapshot synchronously, `read()` loads a fresh one, and `subscribe(listener)` is notified when it changes. A snapshot is an `Observed` value:

| `status`        | Means                                                                       |
| --------------- | --------------------------------------------------------------------------- |
| `uninitialized` | Nothing was read yet.                                                       |
| `loading`       | The first read is in flight.                                                |
| `ready`         | `value` holds the data.                                                     |
| `missing`       | A job handle's job does not exist.                                          |
| `error`         | A read failed. `error` is a `ShiftError`, and `previous` is the last value. |
| `disposed`      | The Shift was disposed. `previous` is the last value.                       |

Snapshots are frozen and keep their identity until the data changes. Committed state is published before listeners run, and a listener that throws never affects the others. While at least one subscription exists and the application is active, handles also poll the queue's revision every two seconds, which is how a change made by another process shows up. Unsubscribing the last observer releases the poll.

`get()` is `uninitialized` until the handle has been read, subscribed to or waited on, so call `read()` when you need the value now. A job, query or owner handle created after `dispose()` does not throw: its `get()` reports `{ status: "disposed", previous: null }` at once.

### Jobs

A `ready` job view carries identity, `state`, `counts`, `timestamps`, `owner` (`{ key, generation }` or `null`), `effect` and `progress`. Its `payload` discriminates what else exists:

- `available`: `input` and `checkpoint` are typed. `output` exists only when `state` is `succeeded`.
- `pruned`: the payload was removed after the job settled. `input`, `checkpoint` and `output` are `null`, and a failed or quarantined job keeps its `error`.
- `incompatible`: the task is not registered (`reason: "task-unavailable"`), its stored version differs from the registered one (`reason: "version"`) or its stored payload no longer passes the task's schemas (`reason: "schema"`). The job is preserved untouched, and `input`, `checkpoint` and `output` are `null`.

After `state === "succeeded"`, `output` is typed and may be `null` when the payload was pruned or incompatible, so one check reads a result without an `available` test. Prefer `jobs.task(name).job(id)` for task-specific types. `jobs.job(id)` accepts any id and exposes the union of the registry. Handles are cached by id in a bounded set: the oldest handle nobody subscribes to is dropped when it fills, so a long-lived app does not grow with every job, and a handle you subscribe to is never dropped.

`job.cancel({ reason? })` writes a durable cancellation intent and resolves with a `status` of `requested` (the job is running), `cancelled-before-start`, `cancelled-after-invocation` (an earlier attempt may have had an effect), `already-settled` or `missing`. It rejects with `VALIDATION` for an empty reason and `TASK_MISMATCH` through a handle of another task.

`job.wait({ signal, timeout })` resolves with a `WaitResult`, the first observation that is not waiting: a job that is terminal, quarantined or incompatible, or a missing job or read error. It never resolves with `uninitialized` or `loading`. It always rejects rather than throws: `TIMEOUT`, `CANCELLED` when the signal aborts, `DISPOSED` when the Shift is disposed before or during the wait, and `INVALID_CONFIGURATION` for a bad `timeout`. None of these cancels the job. `wait()` starts no work, so without `start()`, `run()` or a native callback it only ends through a timeout or an abort.

### Queries

<!-- snippet: fragment -->

```ts
const page = await jobs.query({ limit: 20, order: "oldest" }).read();

if (page.status === "ready" && page.value.next !== null) {
  const following = await jobs
    .query({ limit: 20, order: "oldest", after: page.value.next })
    .read();

  console.log(following.status);
}
```

`jobs.query(options)` and `jobs.task(name).query(options)` return a handle over one bounded page. `limit` defaults to 50 and is at most 200. `order` is `"newest"` (the default) or `"oldest"`. `next` is the sequence to pass as `after`, and `after` continues in the direction of `order`. A full page can give a cursor even when the following page is empty. Other filters are `states` and `owner`, given as the owner's `{ key, generation }` or as the owner handle itself; the payload and settlement filters belong to pruning and are not part of the public query. An empty `states` list matches no jobs, and omitting it matches every state. Filters are fixed when the handle is created, and equivalent options share one handle. Invalid options throw `VALIDATION` before storage is opened.

### Explanations

`await job.explain()` returns a passive observation of why a job is or is not eligible: a list of `blockers` (task version, owner, installation, lifecycle, timing, capacity, foreground, network and scheduler), the lease, the desired and observed scheduling facts, the storage capabilities and `caveats`. It never executes anything and can be stale by the time it is read. A blocker such as `{ kind: "network", verification: "preflight-required" }` means the condition is checked at claim time, not guaranteed.

### Diagnostics

`jobs.diagnostics` keeps the last 100 payload-free events `{ sequence, code, at }`. Use `get()`, `subscribe(listener)`, or `events.subscribe(listener)` for each event as it happens. The codes are listed in [errors](errors.md#diagnostic-codes).

### Maintenance

`jobs.prune({ before, limit? })` removes retained payloads from jobs that settled at or before `before`, for succeeded, failed, cancelled and expired jobs only, and resolves `{ pruned }`. `limit` defaults to 50 and is at most 200, so call again until `pruned` is below it. Quarantined jobs are never pruned. Receipts and small tombstones stay, so recovery by request id keeps working. See [storage](storage.md#pruning-and-retention).
