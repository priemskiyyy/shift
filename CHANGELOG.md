# Changelog

## @priemskiyyy/shift 0.1.2 - 2026-12-31

- Plain data of another JavaScript realm is plain data. A test in Jest runs in a realm of its own, so what `await response.json()` and `structuredClone()` give there comes from another one. `enqueue` rejected it with `VALIDATION`, as "not a plain object". `saveCheckpoint` refused it, and a job with such an output was quarantined with `INVALID_OUTPUT`. All three take it now. A Date, a Map and a class instance are refused as before.
- A finished app is hardly affected, because it has one realm. Tests in Jest are, and code that runs in several realms.

## @priemskiyyy/shift-react-native 0.1.2 - 2026-12-30

- It takes React Native 0.89 too.

## @priemskiyyy/shift-op-sqlite 0.1.1 - 2026-12-30

- It takes `@op-engineering/op-sqlite` 19 too. That one brings SQLite 3.55.0, and the queue keeps the WAL journal there. With 18 nothing changes.

## @priemskiyyy/shift-expo-background-task 0.1.1 - 2026-12-30

- It takes Expo SDK 58 too: `expo-background-task` from 58.0.16 and `expo-task-manager` from 58.0.14. On SDK 57 nothing changes.
- On iOS with SDK 58 it hears that the system ends a wake early. The signal of the running handler is aborted at once, and the job is queued again and need not wait for its lease. `observed.expiration` says `"native"` there, and `"soft-only"` everywhere else as before.
- An expired callback ends after the interruption is stored, or after two seconds. That needs `@priemskiyyy/shift` 0.1.1. With 0.1.0 the callback ends at once, and the interruption is stored right after.

## @priemskiyyy/shift 0.1.1 - 2026-12-30

- A native opportunity that its scheduler cuts off reports after the interruption is stored, and counts it as `interrupted`. Before, it reported at once, with a run that had started and not ended. A storage that does not answer holds the report for two seconds at most.
- The skill `write-adapter` says that a scheduler ends its native callback only after `handle` answered.

## @priemskiyyy/shift-expo-sqlite 0.1.1 - 2026-12-30

- It takes `expo-sqlite` of Expo SDK 58 too. That one brings SQLite 3.53.3, so the queue uses the WAL journal there. The jobs of an app on SDK 57 are kept: its file is converted when it is opened for the first time.
- **There is no way back.** An app on Expo SDK 57 that opens the converted file gets `UNSUPPORTED_VERSION` and runs no job. Do not roll a release back from SDK 58 to 57.

## @priemskiyyy/shift-react-native 0.1.1 - 2026-12-30

- It takes React Native 0.88 too, which Expo SDK 58 brings. Nothing else changes.

## @priemskiyyy/shift 0.1.0 - 2026-12-30

The first stable version. Its code is that of 0.1.0-rc.2. [Verification](docs/verification.md) says what ran on an iPhone and on a Galaxy, and what did not.

- From 0.1.0-rc.2 there is nothing to change over. From an earlier one, read the entry of 0.1.0-rc.2 first: durations are texts, and the network comes from Reach.
- The skill `durable-jobs` in `@priemskiyyy/shift` says that a handler must not wait for a timer in a wake. On some Android phones none fires while the app is hidden, and the wake hangs until Android ends it. Only [the docs](docs/expo.md#the-backgroundtask-scheduler) said so before.

## @priemskiyyy/shift-expo-background-task 0.1.0 - 2026-12-30

- The first stable version. Nothing changes from 0.1.0-rc.2.

## @priemskiyyy/shift-sqlite 0.1.0 - 2026-12-30

- The first stable version. Nothing changes from 0.1.0-rc.2.

## @priemskiyyy/shift-expo-sqlite 0.1.0 - 2026-12-30

- The first stable version. Nothing changes from 0.1.0-rc.2.

## @priemskiyyy/shift-op-sqlite 0.1.0 - 2026-12-30

- The first stable version. Nothing changes from 0.1.0-rc.2.

## @priemskiyyy/shift-react-native 0.1.0 - 2026-12-30

- The first stable version. Nothing changes from 0.1.0-rc.2.

## @priemskiyyy/shift-react 0.1.0 - 2026-12-30

- The first stable version. Nothing changes from 0.1.0-rc.2.

## @priemskiyyy/shift-devtools 0.1.0 - 2026-12-30

- The first stable version. Nothing changes from 0.1.0-rc.2.

## @priemskiyyy/shift 0.1.0-rc.2 - 2026-12-30

- **Security:** the oldest `zod` that Shift accepts is now 4.6.6, before it was 4.1.12. Below 4.6.6, a list schema with a maximum checks every element first and keeps an issue for each bad one, so one oversized list can use up the memory ([GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5), high). Shift itself could not be reached this way, because none of its own schemas is a list with a maximum. Its lists without one are the parts of a key and the states of a query. They come from your code or from the database of the queue, and the new zod reads them as before. Your own schemas can be affected, such as the `input` of a task: they run on the zod that your app installs, so update that one too.
- **Breaking:** `network` takes a `Reach` from `@priemskiyyy/reach` and no longer an object with `read` and `subscribe`. The package `@priemskiyyy/shift-netinfo` is gone. To change over, replace `netInfo({ sdk, platform, reachability: "ignore" })` from `@priemskiyyy/shift-netinfo` with `new Reach({ adapter: netInfo({ sdk, platform, internet: "ignore" }) })`, where `netInfo` comes from `@priemskiyyy/reach-netinfo`. `reachability: "probe"` was the default and is now `internet: "reported"`. You do not have to start the Reach, and Shift never disposes it. Without TypeScript, the old object is taken without an error, and a job that needs the network then never runs.
- **Breaking:** the types `NetworkProvider`, `NetworkEvidence` and `NetworkProviderHarness` and the suite `testNetworkProvider` are gone. The shape that Shift needs is `ReachLike`. A provider of your own becomes an adapter of Reach, and a wrapper around a provider becomes [a wrapper around the Reach](docs/expo.md#network-evidence).
- **Breaking:** on the web and on platforms other than iOS and Android, `reach-netinfo` answers nothing, so a job that needs the network waits. Use `@priemskiyyy/reach-browser` on the web.
- **Breaking:** a `Duration` is a text such as `"20s"` and no longer an object such as `{ seconds: 20 }`. It is a number and then `ms`, `s`, `m`, `h` or `d`. This changes `timing.delay`, `timeout`, `backoff.initial` and `backoff.max`, the second argument of `RetryableJobError`, `yield({ delay })`, `wait({ timeout })`, `run({ budget })`, `retention.payload`, the `interval` of `expoBackgroundTask` and the `budget` of the mock scheduler. Two units become one: `{ minutes: 1, seconds: 30 }` is `"90s"` or `"1.5m"`. For a number that you have, write `` `${seconds}s` ``. The limits are the same, and a fraction of a millisecond is now rounded and not refused. An object is refused with `INVALID_CONFIGURATION`, or `VALIDATION` from `enqueue`, but as a hint for `RetryableJobError` it is ignored, as every hint that is no duration.
- **Look for `context.yield({ delay })` before you update, if you write JavaScript.** With an object it throws inside of your handler, and the job fails with `TASK_FAILED`. Without `retry` that is for good, where 0.1.0-rc.1 went on after the delay. `task()` throws at the start and `enqueue` answers `rejected`, so those are noticed at once, and this one only when the job runs. TypeScript finds each place.
- A wrong `timing.notBefore` is named as `timing.notBefore` again. With a newer `zod`, such as 4.5.0, the message said that `notBefore` is an unknown key. What `enqueue` accepts does not change.
- Stored jobs do not change. Shift stores milliseconds, so a database of 0.1.0-rc.1 keeps its delays, backoffs and timeouts, and a request that was enqueued with an object is recovered with the same length as a text. On iOS and Android the same jobs run in the same states of NetInfo as before.

## @priemskiyyy/shift-expo-background-task 0.1.0-rc.2 - 2026-12-30

- **Breaking:** `interval` is a text such as `"15m"` and no longer an object such as `{ minutes: 15 }`. The installed `@priemskiyyy/shift` reads it, so update both together.

## @priemskiyyy/shift-sqlite 0.1.0-rc.2 - 2026-12-30

- No change of its own. It has the version of the others.

## @priemskiyyy/shift-expo-sqlite 0.1.0-rc.2 - 2026-12-30

- No change of its own. It has the version of the others.

## @priemskiyyy/shift-op-sqlite 0.1.0-rc.2 - 2026-12-30

- No change of its own. It has the version of the others.

## @priemskiyyy/shift-react-native 0.1.0-rc.2 - 2026-12-30

- No change of its own. It has the version of the others.

## @priemskiyyy/shift-react 0.1.0-rc.2 - 2026-12-30

- No change of its own. It has the version of the others.

## @priemskiyyy/shift-devtools 0.1.0-rc.2 - 2026-12-30

- No change of its own. It has the version of the others.

## @priemskiyyy/shift-react-native 0.1.0-rc.1 - 2026-12-29

- A wake no longer hangs between two jobs on an Android phone that stops timers in a hidden app. `yieldToHost()` waits for a timer or an idle callback, whichever is first. Before, a Samsung Galaxy A14 with Android 15 ran one job of such a wake and then held it for 30 minutes, until Android ended it.

## @priemskiyyy/shift-sqlite 0.1.0-rc.1 - 2026-12-29

- The journal follows `sqlite_source_id()` instead of `sqlite_version()`. In an iOS app with both `expo-sqlite` 57 and `op-sqlite` 18, both libraries report one version, because they share the symbol `sqlite3_version` and the linker keeps one. Before, `op-sqlite` was taken for SQLite 3.50.3 there: it got DELETE, and a WAL database that it had written itself was refused with `UNSUPPORTED_VERSION`. With the libraries linked the other way round, an engine without the WAL reset fix got WAL. A queue that `expo-sqlite` wrote so with `0.1.0-rc.0` is refused now, as every WAL database is on such an engine: `op-sqlite` still opens it. Seen on an iPhone 12 Pro with iOS 18.3. `jobs.storage.facts.version` still says what SQLite answers.

## @priemskiyyy/shift-expo-background-task 0.1.0-rc.1 - 2026-12-29

- No change of its own. It has the version of the others.

## @priemskiyyy/shift-expo-sqlite 0.1.0-rc.1 - 2026-12-29

- No change of its own. It has the version of the others.

## @priemskiyyy/shift-netinfo 0.1.0-rc.1 - 2026-12-29

- No change of its own. It has the version of the others.

## @priemskiyyy/shift-op-sqlite 0.1.0-rc.1 - 2026-12-29

- No change of its own. It has the version of the others.

## @priemskiyyy/shift 0.1.0-rc.1 - 2026-12-29

- No change of its own. It has the version of the others.

## @priemskiyyy/shift-react 0.1.0-rc.1 - 2026-12-29

- No change of its own. It has the version of the others.

## @priemskiyyy/shift-devtools 0.1.0-rc.1 - 2026-12-29

- No change of its own. It has the version of the others.

## @priemskiyyy/shift 0.1.0-rc.0 - 2026-12-28

- First release. `Shift` stores typed jobs in a queue, runs their handlers when the host grants an opportunity, and survives restarts with a durable queue adapter.
- Tasks are declared with `task()` and identified by their registry key. `version` defaults to 1, `migrations` upgrade stored jobs, and `input`, `output` and `checkpoint` accept any Standard Schema validator. Persisted data is plain JSON, and a schema's output type never changes what is stored.
- Handlers receive `signal`, `effect.key` and `effect.derive`, `assertCurrent`, `shouldYield`, `saveCheckpoint` and `checkpoint`, `reportProgress`, `yield` and `defer`. `retry`, `owned`, `constraints.network` and a soft `timeout` are task options. A failure retries while `retry.maxRetries` leaves retries, an invalid retry hint is ignored, `PermanentJobError` makes one final and `RetryableJobError` sets the earliest retry time. Three consecutive interrupted runs that save no checkpoint quarantine a job as a crash loop. A `Duration` is a sum of units.
- `enqueue()` never throws for a runtime condition. It resolves to `accepted`, `rejected` with a `ShiftError`, or `unknown`, and the same `request.id` recovers a job after `unknown`. Request ids, effect keys, deduplication, delays, start deadlines and priorities are enqueue options.
- Every write an execution makes is fenced by a lease, an owner revision and a cancellation check in one transaction. Owner generations pause or revoke account-scoped work: an `owned` task takes its owner from the handle passed to `enqueue()` and reads it as `context.owner`. An installation binding refuses claims on a restored database until it is verified.
- `start()` permits foreground execution while the application is active, and `run()` grants one bounded opportunity. A scheduler adapter delivers native callbacks, and a `network` provider supplies evidence for gated tasks. Unknown evidence keeps a job queued.
- A job whose stored payload no longer passes its schema is reported as `payload: "incompatible"` with `reason: "schema"` instead of failing every page it is on. `jobs.status` and `useShiftStatus()` are `{ status }` objects, and `error` carries the `ShiftError`. `wait()` resolves with a `SettledJobView`. `timing.expires` must be after the job becomes eligible. An invalid `reportProgress` is dropped with a `PROGRESS_UNCONFIRMED` diagnostic and never fails the job. `dispose()` waits for in-flight claims to settle and never rejects because a driver failed to close.
- Handles read jobs passively: `get`, `read`, `subscribe`, `explain`, `cancel` and `wait`, which resolves a `WaitResult`. `jobs.storage` reports the adapter and its facts once storage is open, and `jobs.background.status` is `unconfigured` without a scheduler adapter. Queries page with `order`, `after` and `limit`. Diagnostics are payload-free events with a typed `DiagnosticCode`.
- Task schemas accept `JsonInput`, in which a property set to `undefined` is dropped. Validation messages name the path of the field that failed and never its value. Only misconfiguration throws, always as a `ShiftError` built from `{ code, message, cause }` (`ShiftErrorOptions`) whose `code` is a `ShiftErrorCode`. Handles created after `dispose()` report a `disposed` status instead of throwing.
- Entry points: the root, `./mock` (`createMockRuntime`, `createMockScheduler`, `createMockQueue`, `accepted`, and the `MockRuntime` type), `./testing` (`testQueueAdapter`, `testNetworkProvider`, `createSubmission`) and `./adapter`, the storage protocol for queue adapter authors, with `ValueStore`, `SerialQueue` and the persisted schemas. A queue adapter supplies a `QueueDatabase` and ends its `open` with `QueueSession.open`, which creates the namespace record, applies new limits, refuses a changed binding requirement and publishes change hints once for every adapter.
- A Shift is only itself: one with other tasks is refused where a certain Shift is asked for, on TypeScript 5.8 to 7.
- There is no recurrence, exact wake schedule, transactional outbox or exactly-once remote execution. Native device certification is pending: see `compatibility.json`.
- `@priemskiyyy/shift-expo-background-task` needs `expo-task-manager` 57.0.23 or later within 57. In earlier versions JavaScript timers stand still during an Android wake on React Native 0.86, and Shift's budget is a timer. Read in the source, not run on a device.
- The docs say that iOS begins the wait for a wake again at every launch, so an app that is opened more often than its `interval` may never be woken.
- A request id, an effect key, an owner's generation and a name with a NUL character are refused, with the errors that other wrong ones get. `expo-sqlite` cuts a text there on iOS, so two ids that begin alike would become one job. Read in the source, not run on a device.
- A task's `retry`, `timeout` and `constraints` are no part of a request any more, so an update that changes them does not turn the same `request.id` into a `SUBMISSION_CONFLICT`. A stored job keeps the ones it was enqueued with until a new `version` migrates it. `priority` is an enqueue option and still counts.
- A job that ran while the phone slept for longer than its lease is no longer blamed for it. An interrupted run may give its job back after the lease ended as long as nobody else took it, so leaving the foreground never counts as a stall.
- A clock that was set back far no longer lets a dead process hold the queue until the old time comes again. Its lease ends 60 seconds after the next opportunity, and a living process keeps its job.
- An opportunity passes over the jobs of a paused owner instead of trying each one. A backlog of 1,000 or more of them no longer uses up a pass before it reaches the work of others. `QueueTransaction.jobs.candidates` leaves these jobs out, and the shared conformance tests check it.
- `background.refresh()` takes over registration options that an application update changed, such as `interval`. Before, wakes serviced nothing until `enable()` was called again. It never enables what `disable()` turned off.
- The docs name more limits: how few jobs an opportunity reaches behind a long backlog that cannot run, what a report leaves out when an opportunity is cut short, that storage which hangs looks like time that ran out, that a job which yields past its `expires` ends as `expired`, that a namespace created with `installation.identity: null` claims nothing before `verify()`, and that NetInfo can answer with an old state.
- A handler hears that its person signed out, was paused or came back, and that its job was cancelled, also when storage lost its answer to that commit and another commit was told first. Before, it went on until its next heartbeat, up to 15 seconds later. It could save and settle nothing in that time.
- A handler or a listener that calls `dispose()` while `dispose()` tells it so gets the same promise. Before, a second disposal began, and the first one resolved while storage was still closing.
- `dispose()` closes everything else when the `dispose` of a scheduler adapter of your own throws, and its promise rejects with that error. Before, it threw at once, and the running jobs and the storage stayed open.

## @priemskiyyy/shift-react 0.1.0-rc.0 - 2026-12-28

- First release. `ShiftProvider`, `useShift`, `useJob`, `useJobs`, `useShiftStatus` and `useObservable`, typed through the `Register` interface, with the `RegisteredShift` and `ShiftProviderProps` types. `useObservable` reads any Shift observable, such as `jobs.background.status` or a devtools inspector.
- Hooks observe and never start work. The provider owns no lifetime: it never starts, stops or disposes the Shift.
- Requires `@priemskiyyy/shift` 0.1.

## @priemskiyyy/shift-devtools 0.1.0-rc.0 - 2026-12-28

- First release. `devtools(jobs)` returns a passive, frozen snapshot model of the newest 50 jobs, the scheduler's last report and recent diagnostics, with no payloads or effect keys.
- It has no UI and no controls, and attaches to the Shift only while observed. Its snapshot is frozen from the start, keeps its identity while nothing changes, reports the error of a pruned failed job and copies queue errors without their `cause`.
- Requires `@priemskiyyy/shift` 0.1.

## @priemskiyyy/shift-sqlite 0.1.0-rc.0 - 2026-12-28

- First release. `sqlite` is the durable queue engine over one dedicated SQLite connection supplied by a driver mapping. It owns, uses and closes that connection.
- Commands run in `BEGIN IMMEDIATE` transactions after `PRAGMA busy_timeout = 3000`, with no retry loop above it. A failure keeps the driver error as its `cause`, and a failed `COMMIT` that rolls back cleanly is a definite `QUEUE_IO`. Connections that open a fresh file at once all succeed. A lost commit acknowledgement becomes an unknown submission, and a replacement connection never overwrites limits another session stored. Corrupt or future-protocol rows are preserved and skipped without shortening a page, and a damaged namespace record fails with `PROTOCOL`.
- The only options are `kind` and `open`. The journal is chosen from the engine that actually loaded, with full synchronous writes: WAL only on a SQLite with the WAL reset fix, DELETE otherwise. `jobs.storage.facts` reports the version, source, journal and synchronous level, and `./testing` exports `openNodeSqlite` for conformance tests.
- The engine passes the shared queue conformance suite on desktop `node:sqlite`. It has not run in a device build.
- Requires `@priemskiyyy/shift` 0.1.

## @priemskiyyy/shift-expo-sqlite 0.1.0-rc.0 - 2026-12-28

- First release. `expoSqlite` maps `expo-sqlite` onto the SQLite engine and opens a new dedicated connection for every session, with `database.directory` support.
- The pinned `expo-sqlite` bundles a SQLite that predates the WAL reset fix, so the engine selects DELETE on it.
- Requires `@priemskiyyy/shift` 0.1 and `@priemskiyyy/shift-sqlite` 0.1. Not run on a device.

## @priemskiyyy/shift-op-sqlite 0.1.0-rc.0 - 2026-12-28

- First release. `opSqlite` maps `@op-engineering/op-sqlite` onto the SQLite engine, with `database.location` support. Its bundled SQLite contains the WAL reset fix, so the engine selects WAL.
- Only text, numbers and `null` cross the boundary, and any other value fails with `PROTOCOL`.
- Requires `@priemskiyyy/shift` 0.1 and `@priemskiyyy/shift-sqlite` 0.1. Not run on a device.

## @priemskiyyy/shift-expo-background-task 0.1.0-rc.0 - 2026-12-28

- First release. `expoBackgroundTask` defines one namespace-owned TaskManager trampoline and observes its registration, with an `interval` option and a 20 second soft budget. Pass the `expo-background-task` module as `sdk`, the `expo-task-manager` module as `taskManager` and `Platform.OS` as `platform`.
- It unregisters and re-registers only its own task, and reports availability and registration facts without a promised delivery time. Its observation always reports `expiration: "soft-only"`, because the pinned Expo SDK never emits the iOS expiration event, and a callback gives storage five seconds to open.
- Requires `@priemskiyyy/shift` 0.1. No iOS or Android callback has been recorded.

## @priemskiyyy/shift-react-native 0.1.0-rc.0 - 2026-12-28

- First release. `reactNativeRuntime` supplies `AppState`, clocks, timers, randomness and abort controllers. Each `AppState` status has one mapping, and anything else, `extension` among it, is `"unknown"`. An `AppState` that is not available is `"unknown"` and is never subscribed to.
- Requires `@priemskiyyy/shift` 0.1. Not run on a device.

## @priemskiyyy/shift-netinfo 0.1.0-rc.0 - 2026-12-28

- First release. `netInfo` returns a `NetworkProvider` over the NetInfo module you pass in. Pass `Platform.OS` as `platform`: only Android reads NetInfo's expense flag as the system's metering answer, so on iOS and the web a link that is not expensive is `unmetered: "unknown"`.
- Only NetInfo's explicit `none` is offline. Unknown reachability and a metering flag a native module omits stay unknown. `reachability: "ignore"` trusts the link state alone, which is what a cold iOS wake needs because it has no reachability verdict yet.
- Requires `@priemskiyyy/shift` 0.1. Not run on a device.
