---
description: "How Shift works inside: who owns each piece of state, the path of an enqueue and of an execution, the decisions that shape the contracts, and the invariants with the tests that guard them."
---

# Architecture

Shift separates a durable job, an authorized execution and an execution opportunity. Queue mutations are atomic, application code never runs under a database transaction, and a lease protects queue state, not remote effects.

```ts
import { Shift, task } from "@priemskiyyy/shift";
import { createMockQueue, createMockRuntime } from "@priemskiyyy/shift/mock";

const jobs = new Shift({
  namespace: "architecture",
  runtime: createMockRuntime(),
  queue: createMockQueue(),
  tasks: { work: task({ run: () => {} }) },
});

const queued = await jobs.task("work").enqueue(); // a job: committed, not run
const report = await jobs.run(); // an opportunity: one execution is authorized inside it

console.log(queued.status, report.started);
```

Four public entry points exist: the root, `./mock`, `./testing` and `./adapter`. Everything else is internal, and the names below are for understanding, not for importing.

## Owners

Every piece of state has one owner.

| Owner                  | Owns                                                                                                                                                                                                                                                                                         |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Shift`                | The registry, the handle caches, the options and the public facade.                                                                                                                                                                                                                          |
| `QueueClient`          | The queue session's lifetime and the storage status. It opens storage once, shares the opening, and polls the revision for observers.                                                                                                                                                        |
| `QueueSession`         | Every atomic queue command: submit, claim, settle, recover, owner changes, cancellation, migration, pruning. It also creates the namespace record when it opens and publishes a change hint after each commit. It applies the protocol, and the queue adapter supplies only the transaction. |
| `Runner`               | Opportunities, the in-process execution slots, network preflight and the foreground demand started by `start()`.                                                                                                                                                                             |
| `ExecutionScope`       | One execution's authority: its signal, heartbeat, ordered checkpoint writes, throttled progress and settlement.                                                                                                                                                                              |
| `BackgroundController` | Durable scheduling intent and the native observation, reconciled through the scheduler adapter.                                                                                                                                                                                              |
| Handles                | Passive snapshots over a shared `ObservedRecord`: jobs, queries and owners. They hold no execution state.                                                                                                                                                                                    |
| `Diagnostics`          | The bounded, payload-free event list.                                                                                                                                                                                                                                                        |

Execution slots live in module state keyed by namespace, so they outlive a disposed `Shift` while its handler's promise is still pending in this process.

## The path of an enqueue

1. `enqueue()` checks that the Shift accepts work, copies the input into frozen plain JSON and parses the options.
2. The task's schema validates the copy, outside any transaction and within five seconds. The job's policy was fixed when the task was defined, and an owned task takes its owner from the handle passed to `enqueue()`.
3. The immutable envelope is fingerprinted: task identity and version, owner, effect key, input, priority, timing and dedupe. The retries, the timeout and the network constraint belong to the task and not to the request, so they are left out. A request id plus this fingerprint is the submission's identity.
4. `QueueSession.submit` runs one transaction. It returns the existing job for a known request id with the same fingerprint, and rejects a different one. Otherwise it checks the owner, joins a dedupe slot, checks capacity, and writes the job, its receipt and the slot together.
5. The answer is `accepted`. If the commit acknowledgement was lost, the receipt is read back: a match is still `accepted`, and anything else is `unknown`, so the same request id recovers the job.
6. After `start()`, the Runner is nudged.

## The path of an execution

1. An opportunity begins with recovery: running jobs whose lease expired are requeued as interruptions.
2. The Runner scans candidates one at a time, by priority, and by age on every eighth claim. It keeps the scan cursor in memory, so a scan stores nothing. Jobs that ran out of what others left of the last opportunity go first, so that each of them gets a whole one: a healthy job then ends, and one that never ends is counted.
3. A job stored by an older task version is migrated outside a transaction and committed only if its revision and owner revision still match.
4. Capacity and network evidence are checked. Nothing here is a claim yet.
5. `claim` writes a lease with an advancing fence, checking owner state, the namespace limit, scheduling intent and the installation binding in one transaction.
6. The input is validated again.
7. `authorizeInvocation` checks the lease, the owner and, for a native opportunity, the scheduling intent once more, moves the job to `executing`, counts the execution and marks its effect `unknown`. This is the last check before application code.
8. `ExecutionScope` runs the handler. Heartbeats renew the lease, every checkpoint and progress write re-checks it, and a signal reports lost authority.
9. `settle` runs one transaction that re-checks the lease, a cancellation intent and the owner, then records the outcome. A cancelled job stays cancelled whatever the handler returned.

## Decisions

- **Four concepts stay distinct.** Task, job, execution and opportunity do not collapse into each other, and neither do request identity (`request.id`), effect identity (`effect.key`), deduplication and concurrency.
- **Raw JSON is the stored form.** Input is captured synchronously, validated on a copy, and stored as the caller's JSON, never as a schema's transformed output. It is validated again at invocation and hydration.
- **Answers beat exceptions.** Runtime conditions are returned with a `ShiftErrorCode`, and only misconfiguration throws.
- **SDKs are injected structurally.** Adapters take a `<Name>Like` object and import no provider runtime. The React Native runtime is itself an adapter, and the core imports no framework, platform SDK, host clock or host timer.
- **An adapter supplies storage, not rules.** A queue adapter builds a `QueueDatabase` (`facts`, `read`, `transaction`, `close`) and ends its `open` with `QueueSession.open`. Namespace creation, limit changes, the binding check and change hints are written once in core, so no adapter can get them wrong.
- **The SQLite engine owns its connections.** It opens a dedicated connection, uses `BEGIN IMMEDIATE`, and closes what it opened. This is the one place Shift closes a connection, because it opened it.
- **Focused dependencies.** Zod parses persisted records and derives their types. Noble hashes supplies SHA-256 for fingerprints. Task schemas use Standard Schema and need not be Zod.
- **Unknown stays unknown.** A job of an unknown task or a newer version is preserved and reported as incompatible. A queue with an unknown protocol refuses to open. Network evidence that is unknown keeps gated work queued.
- **Types claim only what they can prove.** Lease expiry, cancellation, owner revision and raw storage contents are checked at the transaction boundary, because another process can change them. Shapes are validated at each raw-data boundary: submission, migration output, invocation, checkpoint writes and hydration.
- **Receipts and tombstones are kept.** Payload pruning is bounded, and receipts and minimal tombstones stay indefinitely, so recovery by request id keeps working.
- **Observation creates no demand.** Handles, hooks and devtools read committed state. Committed state is published before listeners run, and a failing listener cannot affect another.
- **Out of scope.** Recurrence, coalescing, a transactional outbox, remote workers and additional scheduler transports do not exist, and no placeholder methods imply that they do.

## Invariants and their tests

| Invariant                                                           | Test                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An acknowledged enqueue is stored, and an ambiguous one recovers    | `Shift.lifecycle.test.ts`: "an ambiguous submission is reported as unknown and recovered by enqueueing again with the same request id"; `sqlite.failure.test.ts` in the SQLite package: "a committed submission survives a lost COMMIT acknowledgement and connection replacement" |
| A request id has one identity                                       | `testQueueAdapter`: "repeated concurrent submissions recover one committed identity" and "a changed request conflicts without changing its job"                                                                                                                                    |
| Two sessions cannot both claim one revision                         | `testQueueAdapter`: "independent sessions cannot both claim one revision"                                                                                                                                                                                                          |
| A stale execution cannot write                                      | `testQueueAdapter`: "stale executions cannot checkpoint or settle a replacement"; `QueueSession.test.ts`: "the fencing counter rejects a stale writer even if execution identifiers collide"                                                                                       |
| A run that slept past its lease only gives its job back             | `testQueueAdapter`: "an interrupted run gives its job back after its lease ended, and every other outcome stays refused"                                                                                                                                                           |
| A committed cancellation beats a late success                       | `testQueueAdapter`: "committed cancellation wins a late handler success"                                                                                                                                                                                                           |
| Accepted work is never evicted                                      | `Shift.edgeCases.test.ts`: "backpressure preserves accepted work and compatible duplicate requests still recover"                                                                                                                                                                  |
| Observation and definition stay passive                             | `Shift.runtime.test.ts`: "ready, observation and define remain passive; an explicit run hydrates transformed output"                                                                                                                                                               |
| Uncertain evidence fails closed                                     | `Shift.edgeCases.test.ts`: "preflight and initial AppState uncertainty fail closed without invoking handlers"                                                                                                                                                                      |
| A database failure never reruns application code                    | `Shift.failures.test.ts`: "settlement persistence failure never reruns application code as a database retry"                                                                                                                                                                       |
| A handler that ignores its lease keeps its slot                     | `Shift.failures.test.ts`: "heartbeat failure ends authority while physical work retains its reservation"                                                                                                                                                                           |
| Disposal is bounded                                                 | `Shift.lifecycle.test.ts`: "disposal finishes within its grace even when opening is stalled and closes a late connection"                                                                                                                                                          |
| Late handles report `disposed`                                      | `Shift.errors.test.ts`: "handles requested after disposal report a disposed snapshot instead of throwing"                                                                                                                                                                          |
| A restored database authorizes nothing by itself                    | `Shift.edgeCases.test.ts`: "durable installation metadata alone never authorizes a new runtime"                                                                                                                                                                                    |
| Crash loops are quarantined, controlled settlements reset the count | `testQueueAdapter`: "three unobserved no-progress interruptions quarantine crash loops"; `Shift.regressions.test.ts`: "a controlled settlement resets the consecutive no-progress count"                                                                                           |
| A slow migration leaves the job queued                              | `Shift.regressions.test.ts`: "a migration that exceeds its budget leaves the job queued instead of quarantining it"                                                                                                                                                                |
| Snapshots are stable and listeners are isolated                     | `ObservedRecord.test.ts`: "stale hydration cannot overwrite a newer snapshot and identical revisions keep reference identity" and "publication isolates throwing listeners and duplicate subscriptions remain independent"                                                         |
| Diagnostics are bounded and isolated                                | `Diagnostics.test.ts`: "diagnostic listeners are isolated, independently removable and bounded to the latest hundred events"                                                                                                                                                       |

The mistakes in `scripts/mutants.mjs` remove guards such as the fence check, the receipt fingerprint comparison and the owner revision check, and the behavioral suites above must catch each.

## Provider facts

Expo shares one worker across tasks, so a registration is not isolated by a JavaScript task name and intervals are hints. The scheduler adapter inspects the actual registration after native calls. See [Expo BackgroundTask](https://docs.expo.dev/versions/latest/sdk/background-task/).

SQLite commands run over an owned connection with explicit write transactions. The journal depends on whether the engine's source id is as new as the WAL reset fix, including two specific backports. The version is not asked, because on iOS it can be another library's. See [SQLite WAL](https://sqlite.org/wal.html).

A type check against an SDK, a desktop SQLite run, a debug trigger, a cold device launch and a naturally observed wake are different levels of evidence. A stable release needs the recorded device matrix, and no local suite supplies it: see [verification](../verification.md).
