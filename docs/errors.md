---
description: "Shift answers runtime conditions instead of throwing: every ShiftErrorCode, every DiagnosticCode, the codes stored on failed and quarantined jobs, and how to branch on each."
---

# Errors

<!-- snippet: fragment -->

```ts
import type { ShiftErrorCode } from "@priemskiyyy/shift";

const retryLater: ShiftErrorCode[] = ["QUEUE_IO", "TIMEOUT"];

const queued = await jobs.task("send").enqueue({ chat: "general", text: "hi" });

if (queued.status === "rejected") {
  if (queued.error.code === "CAPACITY") {
    showBackpressure();
  } else if (retryLater.includes(queued.error.code)) {
    scheduleAnotherAttempt();
  } else {
    showError(queued.error.message);
  }
}

if (queued.status === "unknown") {
  await jobs
    .task("send")
    .enqueue({ chat: "general", text: "hi" }, { request: queued.request });
}
```

A `ShiftError` has a `code`, a message of Shift's own and the underlying error as `cause` when there was one. Messages carry no payloads: a validation message names the path of the field or option that failed, such as `The enqueue options are not valid at timing.delay (unknown secs).`, and never its value. Branch on `code`, never on the message.

## Answers, not throws

A runtime condition such as a full queue, a lost commit acknowledgement or a revoked owner is a normal outcome, so Shift returns it. Only misconfiguration throws, and it always throws a `ShiftError`.

| Surface                                                                                          | Misconfiguration                                                                                                     | Runtime condition                                                                                                            |
| ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `new Shift`, `task()`, `jobs.task(name)`, `toMilliseconds`                                       | Throws `INVALID_CONFIGURATION`.                                                                                      | None.                                                                                                                        |
| `enqueue()`                                                                                      | Invalid options are a `rejected` answer with `VALIDATION`.                                                           | Resolves `accepted`, `rejected` with a `ShiftError`, or `unknown`.                                                           |
| `get()`, `read()`, `subscribe()` on jobs, queries and owners                                     | `jobs.query()` throws `VALIDATION` for invalid options.                                                              | An `Observed` value: `error`, `missing` or `disposed`. Never a rejection.                                                    |
| `cancel()`, `wait()`, `explain()`, `ready()`, `start()`, `prune()`, owner and `background` calls | Reject with `VALIDATION` or `INVALID_CONFIGURATION`. `background.define()` throws `UNAVAILABLE` without a scheduler. | Reject with a `ShiftError`.                                                                                                  |
| `run()`                                                                                          | Rejects with `INVALID_CONFIGURATION` for a budget outside 3 to 60 seconds, and `DISPOSED` after `dispose()`.         | Per-job failures are counted in the `RunReport`. A storage failure while recovering or scanning rejects with a `ShiftError`. |
| A task handler                                                                                   | Throwing is how a handler fails: see [tasks](tasks.md#failures-and-retries).                                         | None.                                                                                                                        |

A handle of any kind created after `dispose()` does not throw. Its `get()` reports `{ status: "disposed", previous: null }` at once.

`enqueue()` converts every `ShiftError` into `rejected`. A storage driver that fails while opening with an error of its own is wrapped as `QUEUE_IO` with the original as `cause`, so it is an answer too. An error from your own code, such as a schema validator that throws, is not converted: it rejects the promise, and it is a bug to fix rather than an answer to branch on. Observations convert every failure into an `error` snapshot.

## Codes

| Code                    | Means                                                                                                                                                                                     | Where you see it                                                                                                                                                                  |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `INVALID_CONFIGURATION` | An option or registry entry is wrong, or storage already holds a different configuration.                                                                                                 | Thrown by construction (including a task that needs network evidence when no `network` provider is configured). Rejected by `run()`. Also an answer when storage refuses to open. |
| `VALIDATION`            | An input, query, option or checkpoint failed its contract.                                                                                                                                | `rejected` answers, thrown query options, rejected `cancel()` and `saveCheckpoint()`.                                                                                             |
| `DISPOSED`              | The Shift or its storage was closed.                                                                                                                                                      | `rejected` answers, a `disposed` snapshot, rejected `wait()`, `ready()` and `run()`.                                                                                              |
| `QUEUE_IO`              | Storage could not complete a command.                                                                                                                                                     | `rejected` answers and `error` snapshots, with the driver error as `cause`. Often worth retrying.                                                                                 |
| `SUBMISSION_UNKNOWN`    | A submission may have committed.                                                                                                                                                          | Thrown by a queue adapter and converted by `enqueue()` into the `unknown` answer.                                                                                                 |
| `SUBMISSION_CONFLICT`   | A request id was reused for a different submission: different input, options, owner or task version.                                                                                      | `rejected` answers.                                                                                                                                                               |
| `DEDUPE_CONFLICT`       | A dedupe key already refers to a different input or mode.                                                                                                                                 | `rejected` answers.                                                                                                                                                               |
| `CAPACITY`              | The queue is full. Accepted work is never evicted.                                                                                                                                        | `rejected` answers.                                                                                                                                                               |
| `STALE_LEASE`           | An execution lost its durable authority.                                                                                                                                                  | Rejected `assertCurrent()` and `saveCheckpoint()` inside a handler.                                                                                                               |
| `OWNER_CONFLICT`        | An owned task was enqueued without an owner, an unowned task was given one, the owner is paused or was never activated, or a generation does not exist or conflicts with the current one. | `rejected` answers and rejected owner calls.                                                                                                                                      |
| `OWNER_REVOKED`         | The owner generation was revoked.                                                                                                                                                         | `rejected` answers and rejected owner calls.                                                                                                                                      |
| `CANCELLED`             | A wait was cancelled. The job is unchanged.                                                                                                                                               | Rejected `wait()` when its signal aborts.                                                                                                                                         |
| `INTERRUPTED`           | The execution opportunity ended.                                                                                                                                                          | Rejected `assertCurrent()` and `saveCheckpoint()` after the opportunity ended.                                                                                                    |
| `TIMEOUT`               | An operation exceeded its soft budget.                                                                                                                                                    | Rejected `wait()`, slow validation in `enqueue()`, and the soft `timeout` of a handler, which is an ordinary failure.                                                             |
| `UNSUPPORTED_VERSION`   | Storage or its protocol version is not supported.                                                                                                                                         | Storage opening: an unknown protocol, or an existing WAL database on an engine without the reset fix.                                                                             |
| `UNAVAILABLE`           | A native capability is not available.                                                                                                                                                     | `background.define()` (thrown) or `enable()` and `disable()` (rejected) without a scheduler, SQLite not applying a setting, or an in-memory SQLite database.                      |
| `TASK_MISMATCH`         | A handle was used with a job of another task.                                                                                                                                             | `error` snapshots and rejected `cancel()` or `explain()` on a task handle.                                                                                                        |
| `PROTOCOL`              | A persisted record violated the queue protocol.                                                                                                                                           | Storage reads and writes that meet a malformed value, and a damaged namespace record when storage opens.                                                                          |

`rejected` is the answer to retry only when the condition can change. `QUEUE_IO` and `TIMEOUT` can. `CAPACITY` can once jobs settle. `VALIDATION`, `SUBMISSION_CONFLICT`, `DEDUPE_CONFLICT` and the owner codes repeat until the caller changes something.

## Diagnostic codes

Diagnostics are payload-free signals about conditions Shift absorbed instead of throwing. Read them from `jobs.diagnostics` (`get()` for the last 100, `subscribe`, `events.subscribe`), or from [devtools](devtools.md). An event is `{ sequence, code, at }`.

| Code                            | Means                                                                                                     |
| ------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `INVALID_CHECKPOINT`            | A handler saved a checkpoint that is not persistable JSON, fails its schema or took too long to validate. |
| `COMPLETION_UNCONFIRMED`        | A settlement or checkpoint could not be confirmed durable. The job is recovered after its lease expires.  |
| `CONDITION_UNAVAILABLE`         | Network evidence could not be read, so gated work stayed queued.                                          |
| `PROGRESS_UNCONFIRMED`          | A best-effort progress write failed.                                                                      |
| `UNREADABLE_QUEUE_ROW`          | Storage holds a damaged or future-protocol row that was skipped.                                          |
| `PHYSICAL_EXECUTION_UNRESOLVED` | Application code outlived its opportunity and still holds its slot.                                       |
| `NATIVE_RECONCILIATION_FAILED`  | Native scheduler registration could not be reconciled.                                                    |
| `FOREGROUND_FAILED`             | A foreground pass started by `start()` ended with an infrastructure failure.                              |
| `EXECUTION_UNCONFIRMED`         | An execution step failed in storage and was abandoned.                                                    |
| `NATIVE_SERVICE_FAILED`         | A native callback ended with an infrastructure failure.                                                   |
| `NATIVE_EVENT_FAILED`           | The operating system reported an error event for a native callback.                                       |
| `NATIVE_EXPIRATION_UNAVAILABLE` | The native opportunity could not report its expiration, so only the soft budget applies.                  |
| `RETENTION_FAILED`              | Pruning old payloads failed; it is retried at the next `start()`.                                         |

A diagnostic is not an error to handle. Count them, show them in a debug screen, or alert on the ones that point at infrastructure.

## Codes on jobs

A job view in the `failed` or `quarantined` state carries `error: { code, category, occurred }`. The category is `application`, `contract` or `interruption`. Shift stores no handler error message: see [troubleshooting](troubleshooting.md#a-job-failed).

| Code                 | State         | Means                                                                          |
| -------------------- | ------------- | ------------------------------------------------------------------------------ |
| `TASK_FAILED`        | `failed`      | The handler threw and the failure was final.                                   |
| `TASK_TIMEOUT`       | `failed`      | The handler outlasted its soft `timeout` and had no retries left.              |
| `INVALID_INPUT`      | `quarantined` | The stored input fails the task's schema.                                      |
| `INVALID_OUTPUT`     | `quarantined` | The handler's return value failed the output schema.                           |
| `INVALID_CHECKPOINT` | `quarantined` | A checkpoint was not persistable or failed its schema.                         |
| `MIGRATION_FAILED`   | `quarantined` | A migration chain was incomplete, threw, or produced input the schema rejects. |
| `NO_PROGRESS`        | `quarantined` | Three consecutive stalls without a new checkpoint.                             |
| `OWNER_REQUIRED`     | `quarantined` | The task is owned now, but the job was enqueued without an owner.              |

A quarantined job is kept for review and never retried automatically, except `MIGRATION_FAILED` and `INVALID_INPUT`, which the next start tries to migrate again.
