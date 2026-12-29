---
description: "Define tasks with typed input, output and checkpoints, retry failures, yield or defer long work, and enqueue jobs with request ids, effect keys, timing and deduplication."
---

# Tasks

```ts
import { z } from "zod";
import { RetryableJobError, task } from "@priemskiyyy/shift";

export const syncPages = task({
  version: 1,
  input: z.object({ collection: z.string() }),
  checkpoint: z.object({ page: z.number() }),
  retry: { maxRetries: 3 },
  constraints: { network: "online" },
  timeout: "2m",
  run: async ({ collection }, context) => {
    let page = context.checkpoint?.page ?? 0;

    while (!context.shouldYield()) {
      const result = await api.fetchPage(collection, page, {
        signal: context.signal,
      });

      if (result.status === "rate-limited") {
        throw new RetryableJobError("Rate limited", `${result.retryAfter}s`);
      }

      if (result.last) {
        return;
      }

      page += 1;
      await context.saveCheckpoint({ page });
    }

    return context.yield();
  },
});
```

`api` is your own client. The handler resumes from the last saved page after a restart, stops cooperatively when its opportunity is about to end, and asks to be run again instead of failing. Register the task under a name in `new Shift({ tasks: { syncPages } })`.

## Identity and versions

The registry key is the task's identity: `jobs.task("syncPages")`. A job stores that name and the task's `version`, which defaults to 1. Keys are 1 to 200 characters without a NUL character, and an unregistered name throws `INVALID_CONFIGURATION` from `jobs.task()`.

Change `version` when the stored input or checkpoint shape changes. A job stored by an older version is migrated at its next opportunity, if the new task declares `migrations`; until then its view reports an incompatible payload with the reason `version`. A job stored by a newer version than the running code is preserved untouched and reports the same.

<!-- snippet: fragment -->

```ts
const previousInput = z.object({ collection: z.string() });

export const syncPagesV2 = task({
  version: 2,
  input: z.object({ collection: z.string(), pageSize: z.number() }),
  migrations: {
    // The key is the version being migrated from.
    1: ({ input }) => ({
      input: { ...previousInput.parse(input), pageSize: 50 },
      checkpoint: undefined,
    }),
  },
  run: () => {},
});
```

A migration runs outside any database transaction, and each step has one second. One that takes longer leaves the job queued for a later opportunity. After three of them in one opportunity the other jobs go first, so a migration that never ends cannot hold up the queue. A missing step in the chain, a migration that throws, or a result the new schema rejects quarantines the job with the code `MIGRATION_FAILED`. A migration never changes a job's owner. A migrated job runs under the new version's retry, timeout and network policy and keeps the priority it was enqueued with. `task()` refuses a `migrations` key that is not an older version number, from 1 up to the version before this one, with `INVALID_CONFIGURATION`.

### Changing a task that has jobs queued

Bump `version` whenever the stored input or checkpoint shape changes. Shift cannot compare schemas, so a changed schema under the same version leaves its stored jobs failing the new schema: they report `payload: "incompatible"` with `reason: "schema"` and are quarantined as `INVALID_INPUT` when they are next claimed.

- **A migration is lazy.** It runs when an opportunity reaches the job and the job is eligible, not when the Shift opens. Until then the view reports an incompatible payload with the reason `version`, and a job delayed with `timing` stays that way until it is due. An `enqueue()` whose dedupe key belongs to a job that is not migrated yet, with the new input shape, answers `DEDUPE_CONFLICT` until it is.
- **A failed migration is tried again at the next start.** A migration that throws, or whose result the new schema rejects, quarantines the job as `MIGRATION_FAILED`, with no diagnostic and no count in `RunReport.quarantined`. The first opportunity after the Shift is constructed migrates it again with the code then running, so shipping a corrected migration, or the version bump you forgot, rescues the job. Until then its view hides the stored `input`. Test every migration against inputs saved from the previous release.
- **Older code leaves newer jobs alone.** A headless callback or a rolled-back build that still runs version 1 reports a version 2 job as incompatible and never claims it. Nothing converts a job back down, so fix forward.
- **`owned` is not migrated.** A migration never sets an owner. A job stored without one is quarantined as `OWNER_REQUIRED` when its task becomes `owned: true`, and the handler never runs.
- **A request id does not cross a version bump.** An `unknown` enqueue from before the update, repeated with the new input shape, answers `SUBMISSION_CONFLICT`, because the request's fingerprint includes the task version and the input. Resolve it before you ship the change.
- **Retries, `timeout` and `constraints` stay with the job.** A stored job keeps the ones it was enqueued with, and an update that changes them under the same version applies to new jobs only. A request id finds its job again all the same. Bump `version`, with a migration that returns `input` and `checkpoint` unchanged, to move jobs that wait to the new ones.
- **What a migration keeps.** The job keeps its id, request id, effect key, priority, counts and dedupe slot, and takes the new version's retry, timeout and network policy. A migration sees only `input` and `checkpoint`.

## Schemas

`input`, `output` and `checkpoint` are [Standard Schema](https://standardschema.dev) validators. The type a caller passes to `enqueue()` and `saveCheckpoint()` is the schema's input type, and the handler receives its output type, so a transform runs on the way in and never changes what is stored.

- The stored form is the raw JSON the caller passed. Shift copies it synchronously when `enqueue()` is called, so mutating the object afterwards changes nothing.
- Persisted data must be plain JSON: at most 64 KiB, at most 32 levels deep, with no cycles, accessors, sparse arrays, `__proto__` keys, `NaN` or `Infinity`. Anything else is `VALIDATION`: see [what is stored](#what-is-stored).
- A task without `input` is enqueued as `enqueue(options?)`. A task without `output` returns nothing, or a continuation, and returning any other value is a type error.
- An output that fails its schema quarantines the job with `INVALID_OUTPUT` and leaves its effect `unknown`. An object that merely resembles a continuation is ordinary output and must satisfy the schema.
- Validation runs outside database transactions with a five-second budget. A slow validator makes `enqueue()` answer `rejected` with `TIMEOUT`.
- A schema failure says where, never what: `The task schema rejected the value at id.` names the field path and omits the value, because a message could quote private data.

Any validator that implements Standard Schema works in `input`, `output` and `checkpoint`, such as Valibot or ArkType, and is passed exactly as a Zod schema is. Zod stays a dependency of the core for the records it persists.

### What is stored

Shift stores what `JSON.stringify` would write, and checks it when it copies the value in:

- A property set to `undefined` is dropped, so an optional field you leave `undefined` is simply absent. This holds for `enqueue()` input, handler output and checkpoints.
- An `undefined` array item, a `Date`, a `Map`, a `Set`, a class instance, a function, a symbol and a `bigint` are refused. Convert a `Date` with `toISOString()` before it goes in.
- A refusal names the path and the reason, for example `Expected bounded plain JSON data, but the value.items[1] is a function, which JSON cannot hold.`
- Zod's `.optional()` fields work with `exactOptionalPropertyTypes` on or off. Shift's `JsonInput` type accepts a property whose type includes `undefined`, so a schema with optional fields compiles in both modes.

## The handler context

| Field                          | Use                                                                                                                                                                 |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `job.id`                       | The job's identifier.                                                                                                                                               |
| `owner`                        | Present when the task declares `owned: true`: the `{ key, generation }` the job was enqueued under. See [ownership](ownership.md).                                  |
| `signal`                       | Aborts when the opportunity ends, the soft `timeout` passes, the lease is lost or a cancellation of this job is noticed. Pass it to the requests the handler makes. |
| `effect.key`, `effect.derive`  | A stable idempotency identity: see [effects](#effects-and-idempotency).                                                                                             |
| `assertCurrent()`              | Re-reads the durable lease, owner and cancellation. Rejects with `INTERRUPTED` or `STALE_LEASE` when the execution is no longer current.                            |
| `shouldYield()`                | `true` once the signal aborted or three seconds of the opportunity's budget remain.                                                                                 |
| `checkpoint`, `saveCheckpoint` | Present when the task declares a `checkpoint` schema. `saveCheckpoint(value)` is ordered and durable once it resolves.                                              |
| `reportProgress(progress)`     | Best-effort UI telemetry: `completed`, `total`, `fraction`, `unit`, `message`. At most one durable write per second. It is never a resume cursor.                   |
| `yield({ delay? })`            | Return it to queue another slice without a failure. The default delay is one second.                                                                                |
| `defer({ reason, until? })`    | Return it to record a blocker. `until` is epoch milliseconds, as `runtime.now()` reports, and defaults to 30 seconds from now.                                      |

`saveCheckpoint` rejects with `VALIDATION` for a value that is not persistable JSON or fails the schema, and the job is then quarantined with `INVALID_CHECKPOINT`. A checkpoint that was issued but could not be written prevents the job from succeeding, even if the handler never awaited it: the job stays unsettled and is recovered after its lease expires.

Cancellation is cooperative. `job.cancel()` writes a durable intent. A handler that keeps running cannot record success: when it settles, a job with a cancellation intent becomes `cancelled` and its output is discarded. A handler learns of the intent through `signal` when the cancel was committed through the same Shift instance, and otherwise at its next heartbeat (every 15 seconds) or `assertCurrent()`.

## Failures and retries

| The handler                              | Result                                                                                                    |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Returns a value or nothing               | `succeeded`, after the output passes its schema.                                                          |
| Returns `context.yield()`                | `queued` again as a continuation. Failure retries are not consumed.                                       |
| Returns `context.defer(...)`             | `blocked` until `until`, at least one second from now.                                                    |
| Throws `PermanentJobError`               | `failed`. No retry, whatever is left.                                                                     |
| Throws `RetryableJobError`               | Retried, after at least its `retryAfter`, while the job has retries left.                                 |
| Throws any other error                   | Retried while the job has retries left, and `failed` once they run out.                                   |
| Is interrupted by the opportunity ending | `queued` again as `interruption-recovery`. No failure is counted: see [interruptions](#interruptions).    |
| Outlasts `timeout`                       | An ordinary failure: retried while the job has retries left, `failed` after with the code `TASK_TIMEOUT`. |

A retry needs `retry: { maxRetries }` with at least 1, because `maxRetries` defaults to 0 and a task without a retry policy fails on its first error. Within `maxRetries`, every error retries except `PermanentJobError`, so a handler decides by what it throws: map a final rejection to `PermanentJobError` and let everything else retry. `RetryableJobError(message, retryAfter?)` is for a server's `Retry-After`: it sets the earliest time the retry may start and changes nothing else.

`backoff` is `{ initial, max, jitter }` and defaults to 5 seconds, 5 minutes and `"full"`. `jitter` is `"none"` or `"full"`. The delay doubles with each failure and is capped at `max`, and `"full"` jitter picks a random point between zero and that value. A retry never starts sooner than one second after the failure, and the `retryAfter` of a `RetryableJobError` is a floor under the computed delay. A retry that would start at or after the job's `expires` time settles the job as `expired` instead.

Throwing from the handler never needs a special error to yield or defer: those are return values.

A retry hint that is not a valid `Duration`, such as `"NaNs"` from a missing `Retry-After` header, is ignored and the backoff applies. A delay beyond the safe integer range is capped, so an extreme `retryAfter` or `yield` delay parks the job instead of failing it.

Shift keeps no message from a handler's error: a failed job reports only its code (`TASK_FAILED` or `TASK_TIMEOUT`) and category. Log inside the handler, then rethrow. See [troubleshooting](troubleshooting.md).

## Interruptions

An opportunity can end while a handler runs: the application leaves the foreground, a native callback expires, or the process dies. A known end is recorded as an interruption and the job is queued again after one second. It does not count as a failure.

A run that ends without settling is a stall when the process died (the lease expired unobserved), the handler outlasted its budget or an unexpected error stopped the run from settling, and the job saved no new checkpoint during that run. A handler that started after others in the same opportunity and ran out of the rest is not stalled: its job is queued again, nothing is counted, and it begins the next opportunity of this process, so it gets a whole one. A handler that needs less than about 17 of the 20 seconds is therefore never taken for a crash loop, however full the queue is, and one that never ends is quarantined after three to nine runs, depending on what else is due. Shift remembers that order in memory, so this holds while one process lives. What was cut short is done again, so a handler that can take longer than a few seconds is better off with checkpoints. After three consecutive stalls the job is quarantined with `NO_PROGRESS`. A new checkpoint, a yield, a deferral or a failure resets the count, and an interruption that is not a stall, such as the application leaving the foreground, never counts toward it. That holds also when the phone slept for longer than the lease before the application heard of it: a run that was interrupted gives its job back as long as nobody else took it. A quarantined job is never retried automatically, and it still counts toward `limits.capacity`: call `job.cancel()` to clear it, and enqueue a new job if the work should run again. See [troubleshooting](troubleshooting.md#a-job-is-quarantined).

## Constraints and concurrency

`constraints: { network: "online" | "unmetered" }` gates admission on the [`network`](lifecycle.md#network-evidence) of the Shift. Shift reads it before it claims the job. If the network is not what the task needs, is unknown or cannot be read, the job stays queued and the handler is not invoked. Registering such a task without a `network` is a configuration error, so the Shift refuses to construct. The check is a preflight: nothing aborts a handler whose connection drops later.

`limits.concurrency` on the Shift caps all running jobs in the namespace, and defaults to 1. There is no per-task or per-key cap: use [owners](ownership.md) to separate accounts and `dedupe` for single flight. A handler that ignores its signal keeps its slot reserved in the process until its promise settles, even after its lease was lost.

## Enqueue

<!-- snippet: fragment -->

```ts
const expires = Date.now() + 3_600_000;

const queued = await jobs.task("syncPages").enqueue(
  { collection: "photos" },
  {
    request: { id: "sync-photos-2026-10-02" },
    effect: { key: "sync-photos" },
    timing: { delay: "5s", expires: { at: expires } },
    priority: 1,
    dedupe: { key: ["photos"], mode: "join-pending" },
  },
);
```

| Option     | Meaning                                                                                                                                                                                                                 |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `request`  | `{ id }`. The submission identity, scoped to the namespace, task and owner generation. Reusing an id with the same arguments recovers the original job.                                                                 |
| `effect`   | `{ key }`. The idempotency identity handlers see as `context.effect.key`. A string of 1 to 1,024 characters that defaults to the job's id.                                                                              |
| `dedupe`   | `{ key, mode }`. A second job with the same key and the same input joins the first instead of being created. The key is an array of parts, and its encoded form is at most 1,024 characters.                            |
| `timing`   | `{ delay }` or `{ notBefore }`, never both, plus `expires: { at }`. `expires` is the last admissible start, not a completion deadline. It holds for every start: a job that yields or defers past it ends as `expired`. |
| `priority` | An integer from -5 to 5, default 0. Higher runs first. Every eighth claim takes the oldest eligible job so low priorities are not starved.                                                                              |
| `owner`    | An [owner handle](ownership.md), required exactly when the task declares `owned: true`.                                                                                                                                 |

### Time

A relative time is a `Duration`: `timing.delay`, `timeout`, `backoff`, `retryAfter`, `yield({ delay })` and the `wait()` timeout. A `timeout` and a `wait()` timeout are counted by a host timer, which holds at most 2,147,483,647 milliseconds (about 24.8 days) and fires at once above it, so `task()` and `wait()` refuse a longer one with `INVALID_CONFIGURATION`. An absolute time is a number of epoch milliseconds, as `runtime.now()` reports: `timing.notBefore`, `timing.expires.at`, `defer({ until })` and `prune({ before })`. Mixing them up is caught for `expires`, because `expires: { at: 3_600_000 }` is a date in 1970 and `enqueue` answers `rejected` with `VALIDATION` instead of expiring the job at once. A `notBefore` or `until` in the wrong unit is still only a different time. A mock test reads the clock of its mock runtime, so use `runtime.now() + 3_600_000` there.

A `Duration` is a text of a number and a unit: `"250ms"`, `"20s"`, `"1.5h"`. The units are `ms`, `s`, `m`, `h` and `d`, nothing stands between them and the number, and the result is rounded to whole milliseconds. TypeScript refuses `"soon"`, `"20"` and `20`. It lets `"20 s"` and `"-5s"` through, and Shift refuses them when it runs. For a number that you have, write it into the text: `` `${seconds}s` ``.

`join-pending` releases its slot when the first job is claimed, so a later enqueue creates a new job. `join-active` holds it until the job is terminal, including while it retries or is quarantined. A dedupe key that already refers to a different input is `DEDUPE_CONFLICT`. A job that waits past its `expires` time can no longer start, so it holds its key only until the next enqueue with that key, which settles it as `expired` and creates a new job.

### The three answers

<!-- snippet: fragment -->

```ts
if (queued.status === "accepted") {
  console.log(queued.job.id);
}

if (queued.status === "rejected") {
  console.log(queued.error.code);
}

if (queued.status === "unknown") {
  // Enqueue again with the same request id and input.
  await jobs
    .task("syncPages")
    .enqueue(
      { collection: "photos" },
      { request: queued.request, effect: { key: "sync-photos" } },
    );
}
```

- `accepted` carries a job handle and means the queue committed the job. The job may have been recovered by request id or joined by deduplication rather than newly created.
- `rejected` carries a `ShiftError`. The queue is unchanged. Capacity, an invalid option, a conflicting request id, a revoked owner and a disposed Shift all arrive here, with distinct codes.
- `unknown` means the commit may have happened. Enqueue again with the same `request.id` and the same arguments, including `effect`, `timing` and `priority`. The answer is `accepted`: with the original job if the first commit happened, and with a new job if it did not. If the arguments, the owner or the task's version differ from a committed submission, it is `rejected` with `SUBMISSION_CONFLICT`. A task that has other retries by now is no difference. If you did not pass a `request.id`, `queued.request` holds the one Shift generated.

A recovered relative `delay` never moves the original job's eligibility. Recovery works at queue capacity too.

## Enqueueing from a handler

A handler may enqueue more jobs through the Shift it belongs to, for a fan-out or a chain. The Shift's type is built from the registry that holds the handler, so TypeScript cannot infer the handler's return type from a body that refers back to the Shift: it reports `TS7022` ("implicitly has type 'any'") on the Shift and on `run`. Annotate the handler's return type and the cycle is broken.

<!-- snippet: fragment -->

```ts
export const fanOut = task({
  input: z.object({ ids: z.array(z.string()) }),
  run: async ({ ids }): Promise<void> => {
    for (const id of ids) {
      await jobs.task("syncPages").enqueue({ collection: id });
    }
  },
});
```

## Effects and idempotency

`context.effect.key` is stable across retries, interruptions and recovery of one job. `context.effect.derive(parts)` extends it with typed parts, so a handler with several remote calls can give each its own stable key. Send the key to the backend as an idempotency key when the operation must be safe to replay.

A lease fences queue state, not a remote server. A handler whose lease was lost can still have a request in flight, and the backend only sees obsolete requests as duplicates if you give it a key.

The job view reports `effect.outcome`:

- `not-started`: no invocation was authorized.
- `unknown`: an invocation was authorized. That includes a crash immediately after authorization, so "unknown" can mean the handler never ran.
- `reported-complete`: the handler returned and the queue recorded it.

A cancelled or failed job keeps the outcome it reached. Review `unknown` jobs before replaying a business operation deliberately: enqueue a new job with an explicit `request.id` and the original `effect.key` to replay the same operation, and a new key only for a genuinely new one.
