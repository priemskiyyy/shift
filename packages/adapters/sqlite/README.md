# @priemskiyyy/shift-sqlite

SQLite for Shift: a durable transactional queue over any dedicated SQLite connection you open. It is the engine under [`@priemskiyyy/shift-expo-sqlite`](../expo-sqlite) and [`@priemskiyyy/shift-op-sqlite`](../op-sqlite).

## Installation

```sh
pnpm add @priemskiyyy/shift @priemskiyyy/shift-sqlite
```

You install this package directly only to map another SQLite driver, or to test an adapter. Applications use one of the two device adapters, which depend on it.

## Create a queue

```ts
import { sqlite } from "@priemskiyyy/shift-sqlite";
import type { SqliteDatabase } from "@priemskiyyy/shift-sqlite";

declare const openDedicated: (name: string) => Promise<SqliteDatabase>;

export const queue = sqlite({
  kind: "my-driver",
  open: () => openDedicated("shift.db"),
});
```

`SqliteDatabase` is one dedicated connection with `execAsync`, `runAsync`, `getFirstAsync`, `getAllAsync` and `closeAsync`. Rows hold text, numbers and `null`. The engine opens the connection through `open`, owns it and closes it, so nothing else may share it.

## Options

| Option | Type                            | Description                                                                      |
| ------ | ------------------------------- | -------------------------------------------------------------------------------- |
| `kind` | `string`                        | The adapter kind in diagnostics and `jobs.storage.kind`, such as `"expo-sqlite"` |
| `open` | `() => Promise<SqliteDatabase>` | Opens one new dedicated connection each time it is called                        |

There is nothing else to set. The engine reads the source id of the SQLite it loaded and picks the journal: WAL only on a SQLite with the WAL reset fix, DELETE otherwise, always with full synchronous writes. `jobs.storage.facts` reports what it chose (SQLite `version`, `source`, `journal` and `synchronous` level) once storage is open. See [storage and recovery](../../../docs/storage.md).

## Behavior

- **Commands are atomic.** Each runs in `BEGIN IMMEDIATE` and `COMMIT` on the owned connection, and application code never runs inside one.
- **A lost commit acknowledgement is reported as unknown.** The connection is discarded, and `enqueue()` recovers the job by its receipt if the commit happened. The first statement on a connection is `PRAGMA busy_timeout = 3000`, and a command that still fails is `QUEUE_IO` with the driver error as its `cause`.
- **WAL is chosen only on a safe engine.** That means 3.44.6 or later on 3.44, 3.50.7 or later on 3.50, 3.51.3 or later on 3.51, and later releases. An existing unsafe WAL database is refused with `UNSUPPORTED_VERSION`. Settings are read back, and a refusal is `UNAVAILABLE`. An in-memory database is not supported.
- **Concurrent cold opens succeed.** Switching the journal needs exclusive access, and a connection waits for open readers only up to the busy timeout, so a connection that loses that race accepts the journal the winner set.
- **Limits follow the app, binding does not.** Reopening a namespace with different `limits` adopts them; a different answer to whether an `installation` binding is required fails with `INVALID_CONFIGURATION`.
- **Damaged rows are preserved and skipped,** with an `UNREADABLE_QUEUE_ROW` diagnostic. They still count toward capacity.

## Tests

The engine passes the shared conformance suite over real `node:sqlite` connections, in WAL and DELETE mode. That is desktop evidence. The `/testing` entry exports `openNodeSqlite(path)`, a real `node:sqlite` connection in a worker thread, for conformance tests only. Through its two adapters the engine also ran on an iPhone 12 Pro and a Samsung Galaxy A14: see [verification](../../../docs/verification.md#on-real-phones).

## License

MIT
