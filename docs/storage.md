---
description: "Choose a queue adapter, read the SQLite engine's journal and durability facts, and understand namespaces, limits, leases, recovery and pruning."
---

# Storage and recovery

```ts
import * as SQLite from "expo-sqlite";
import { Shift } from "@priemskiyyy/shift";
import { reactNativeRuntime } from "@priemskiyyy/shift-react-native";
import { expoSqlite } from "@priemskiyyy/shift-expo-sqlite";
import { AppState } from "react-native";
import { randomUUID } from "expo-crypto";

const jobs = new Shift({
  namespace: "app-v1",
  runtime: reactNativeRuntime({ appState: AppState, randomUUID }),
  queue: expoSqlite({ sdk: SQLite, database: { name: "shift.db" } }),
  tasks: {},
});

await jobs.ready();

const { facts } = jobs.storage;

if (facts !== null) {
  console.log(facts.version, facts.journal);
}
```

`jobs.storage` is a frozen `{ kind, capabilities, facts }`. `facts` is `null` until storage is open, then a flat record of what the adapter reported, typed `StorageFacts` (`Record<string, string | number | boolean>`). The SQLite engine reports the engine's `version` and `source` (a long build identifier), the effective `journal` (`"wal"` or `"delete"`) and the `synchronous` level as a number (2 is `FULL`, 3 is `EXTRA`), each read back from the database. Read it on a device: the engine a provider ships is evidence, and the provider's version number alone is not.

## Queue adapters

| Adapter                          | Persistence | Coordinates                      | Use                             |
| -------------------------------- | ----------- | -------------------------------- | ------------------------------- |
| `createMockQueue()` from `/mock` | Ephemeral   | One process                      | Tests and demos                 |
| `sqlite()` from `shift-sqlite`   | Durable     | Every connection to the database | The engine behind the two below |
| `expoSqlite()`                   | Durable     | The same                         | Expo apps over `expo-sqlite`    |
| `opSqlite()`                     | Durable     | The same                         | Apps over `op-sqlite`           |

Every adapter declares accurate capabilities, readable as `storage` in a job's `explain()`: `persistence`, `coordination` (`"process"` or `"database"`) and `changeHints`. Change hints are `"local"`: a commit made through one Shift notifies that Shift's observers at once and names the jobs and owners it wrote, so a handle reloads only when its own record changed, and a commit by another Shift or process is found by the two-second revision poll, which reloads every handle.

The mock queue shares state between every Shift opened from the same factory with the same namespace, which lets a test model a restart by disposing one Shift and constructing another over the same queue. Nothing in it survives the process.

## Choosing a SQLite adapter

Both device adapters are thin mappings over one engine, `@priemskiyyy/shift-sqlite`. They differ in the SQLite they bundle:

| Adapter                          | SDK                            | Bundled SQLite in the pinned SDK | Journal the engine selects |
| -------------------------------- | ------------------------------ | -------------------------------- | -------------------------- |
| `@priemskiyyy/shift-expo-sqlite` | `expo-sqlite` 57               | 3.50.3                           | `delete`                   |
| `@priemskiyyy/shift-expo-sqlite` | `expo-sqlite` 58               | 3.53.3                           | `wal`                      |
| `@priemskiyyy/shift-op-sqlite`   | `@op-engineering/op-sqlite` 18 | 3.53.4                           | `wal`                      |
| `@priemskiyyy/shift-op-sqlite`   | `@op-engineering/op-sqlite` 19 | 3.55.0                           | `wal`                      |

The versions are read from the vendored sources of expo-sqlite 57.0.3 and 58.0.20, and of op-sqlite 18.2.5 and 19.1.1. An iPhone and an Android phone loaded exactly these: see [verification](verification.md#on-real-phones).

```ts
import * as OPSQLite from "@op-engineering/op-sqlite";
import { opSqlite } from "@priemskiyyy/shift-op-sqlite";

const queue = opSqlite({
  sdk: OPSQLite,
  database: { name: "shift.db" },
});
```

`opSqlite` also accepts `database.location`, and `expoSqlite` accepts `database.directory`. The two SDKs put a database of the same name in different places by default: expo-sqlite uses its own `SQLite` directory, and op-sqlite uses the platform's default database directory (the iOS Library directory) unless `location` says otherwise. Switching a shipped app from one adapter to the other therefore opens a new, empty file and the old jobs appear to be gone: pass a `location` or `directory` that points at the old file, or move the file once. The engine has no journal or durability option: it decides from the SQLite it loaded. The engine needs a file: an in-memory database such as `:memory:` cannot hold the durability settings and fails with `UNAVAILABLE`. Use `createMockQueue()` for tests that need no disk.

## Durability

The engine picks a journal from `sqlite_source_id()`, which begins with the day of the SQLite code that runs. In an iOS app that has both `expo-sqlite` and `op-sqlite`, `version` can be the other library's: the two share one symbol, and the linker keeps one. `source` is always the engine's own.

- It selects WAL only for a SQLite release that contains the WAL reset fix: 3.44.6 or later on the 3.44 branch, 3.50.7 or later on 3.50, 3.51.3 or later on 3.51, and any later 3.x. Their code is from 5 March 2026 or later. An engine with older code gets DELETE, and so does one whose source id is not that of SQLite, such as Turso, which names the day of its build.
- An existing WAL database on an engine without the fix is refused with `UNSUPPORTED_VERSION`. There is no automatic live downgrade: that needs an application-controlled exclusive migration.
- Synchronous is always full: `synchronous = FULL` (2) under WAL, and `EXTRA` (3) under DELETE. There is no setting that trades commits for speed.
- Several connections opening a fresh file at once all succeed. Switching the journal needs exclusive access. SQLite's busy timeout waits for an open reader, up to three seconds, but not for another connection that is switching, so a connection that loses that race accepts the journal the winner set.

The engine reads every PRAGMA back and fails with `UNAVAILABLE` if SQLite did not apply it. See [SQLite's WAL documentation](https://sqlite.org/wal.html).

An acknowledged `enqueue()` is as durable as SQLite's `FULL` synchronous mode on that device's storage.

## Connections and transactions

The engine opens its own dedicated connection for every session, owns it and closes it. Nothing else may share it. Write commands run through a serial queue with `BEGIN IMMEDIATE` and `COMMIT`, so two independent connections race through SQLite's locks and constraints. Validators, migrations and handlers never run inside those transactions.

The first statement on a connection sets `PRAGMA busy_timeout = 3000`, so SQLite itself waits up to three seconds for another connection. There is no retry loop above it. A read or a write that still fails is `QUEUE_IO` carrying the driver error as its `cause`, and so is a failed `COMMIT` that rolls back cleanly.

A failure after `COMMIT` was sent whose rollback cannot be confirmed is ambiguous. The connection is discarded and the commit surfaces as `SUBMISSION_UNKNOWN`, which `enqueue()` converts into the `unknown` answer after trying to read the durable receipt. Shift never falls back to memory when the disk fails. A native callback gives storage five seconds to open, so a wake that finds the database locked longer than that fails with `QUEUE_IO` instead of reporting finished work.

## Namespaces and limits

`namespace` names one queue inside the database, and one database can hold several. Its `limits.concurrency` and `limits.capacity` are tuning: an app update may change them, and reopening the namespace adopts the new values. They belong to the namespace and the last Shift to open it wins, so every Shift on a namespace, in the foreground and in a headless callback, should pass the same limits, ideally from one module-scope configuration. Whether the Shift has an `installation` binding is part of its identity: opening an existing namespace with a different answer fails with `INVALID_CONFIGURATION`, and the Shift's `status` becomes `error`. Move to a new namespace at a reviewed boundary to change it.

`limits.capacity` counts non-terminal jobs, including quarantined ones and jobs whose stored record cannot be read. At capacity, `enqueue()` answers `rejected` with `CAPACITY` and never evicts accepted work. Recovery by request id and joining a deduplicated job happen before the capacity check, so they still succeed.

## Leases and recovery

Claiming a job writes a lease: job, runner, execution, namespace and a fence that only advances. Every write an execution makes re-reads the lease, the cancellation intent and the owner revision in one transaction, so a replaced or expired execution cannot checkpoint or settle. Giving the job back is the one exception: an interrupted run may do it after its lease ended while the fence is still its own, because nothing it did is recorded by that. A claim alone does not count as an execution. Authorization immediately before the handler is entered does, and it marks the effect `unknown`: a crash after authorization leaves an uncertain effect even if no handler instruction ran.

Each opportunity first recovers running jobs whose lease expired and requeues them as `interruption-recovery`. Lease expiry and eligibility use wall-clock time, and local budgets use monotonic time. A clock jump can delay work or cause a conservative interruption, and no exact cross-process timing is promised. After the clock was set back, a lease from before can end far in the future. The next opportunity shortens it to 60 seconds from now: a living process renews it long before that, and a dead one does not hold the queue until the old time comes again. A `delay`, a retry and `notBefore` still wait for the time that was stored.

## Compatibility

The file records one protocol number, and an engine speaks exactly one. Any other number, older or newer, refuses to open with `UNSUPPORTED_VERSION`, and the message names both numbers. The check runs before the engine changes the journal and again under the write lock, so a process that starts while another release is rewriting the file still refuses. A refused open leaves the file byte for byte unchanged and deletes nothing. `jobs.status` becomes `error`, `ready()` and `run()` reject with the code, and `enqueue()` answers `rejected` with it, so run the release that wrote the file to read it again. Rolling an application back to a build that speaks an older protocol than its file therefore fails closed: ship a forward fix instead.

A job record also carries its own `protocol`. A stored job that cannot be parsed, or that a newer protocol wrote, is preserved, skipped, and reported as an `UNREADABLE_QUEUE_ROW` diagnostic, so it cannot hide healthy rows after it. It keeps counting toward capacity until the application repairs it. Reading such a payload yields a read error and never unchecked typed data.

A process that opened the file before a newer release rewrote it is not told: it keeps writing records in its own shape until it closes. That needs two builds alive against one file at once, which an application update does not normally produce.

## Moving a queue

A queue is a file plus a namespace, and Shift has no export or import: a job's receipt, deduplication slot, owner generation and lease are rows that refer to each other, so a copy of some rows is not a queue. These moves are supported:

- **A new build of the application, same file.** Nothing to do. The limits are adopted when the namespace reopens.
- **Another SQLite adapter.** Point the new adapter at the old file, or move the file once, as described in [choosing a SQLite adapter](#choosing-a-sqlite-adapter). The first open by an engine that selects WAL, such as `op-sqlite`, converts a DELETE-journal file to WAL, and an engine without the reset fix, such as `expo-sqlite` 57, then refuses that file with `UNSUPPORTED_VERSION`. Treat `expo-sqlite` to `op-sqlite` as one way.
- **A new namespace**, to change the `installation` binding or to start a clean history. Nothing moves. Keep a Shift on the old namespace in the same file and `start()` it until its queued jobs settle, then stop opening it. Its jobs, receipts and tombstones stay in the file. A namespace cannot be renamed, because every stored record repeats it.

## Pruning and retention

`retention: { payload: "30d" }` makes Shift prune old payloads on its own: each `start()` runs a bounded sweep of up to 20 pages of 50 of the oldest settled jobs older than the window, and a failure only emits `RETENTION_FAILED` and is retried at the next start. It never runs while the Shift is only observed or run by hand.

`jobs.prune({ before, limit? })` removes retained payloads from succeeded, failed, cancelled and expired jobs that settled at or before `before`, in epoch milliseconds. `limit` defaults to 50 and is at most 200, so call it again until `pruned` is below `limit`. Quarantined jobs are never pruned. It keeps a small tombstone with the job's state, counts, timestamps and effect history. A succeeded job's output goes too, so its view reports `payload: "pruned"`. Submission receipts are kept, so recovery by request id still works after pruning. Shift keeps tombstones and receipts indefinitely. An application with unbounded history should plan archival and a new namespace at a reviewed boundary. Never delete a live WAL file by hand: SQLite checkpoints on its own and removes the WAL file when the last connection closes.

## Caveats

- A handler must not wait for a dependent job that needs the same saturated concurrency slot. There is no dependency graph and no reentrant bypass.
- A job's stored payload is application data in plaintext. Put references in the queue and resolve secrets inside the task. See [security](https://github.com/priemskiyyy/shift/blob/main/SECURITY.md).
- Claiming stays cheap as the queue grows: the next job is one indexed seek per waiting state, so a backlog or a long history does not slow it. The work that still reads history is a `jobs.query` over rare states, an `owner` filter and a prune page. They grow with the number of rows, to hundreds of milliseconds at 100,000 rows on a desktop and several times that on a phone, which is why history should be archived at a reviewed boundary.
- Every commit tells every subscribed handle to reload, so a screen that subscribes one handle per row costs one read per row per commit. Read a list through one `jobs.query()` handle instead of a `useJob` per row.
