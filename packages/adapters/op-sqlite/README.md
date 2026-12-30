# @priemskiyyy/shift-op-sqlite

op-sqlite for Shift, over the `@op-engineering/op-sqlite` module your app already has. It maps the SDK onto the [`@priemskiyyy/shift-sqlite`](../sqlite) engine, and its bundled SQLite is recent enough for the engine to choose WAL on a device.

## Installation

```sh
pnpm add @priemskiyyy/shift @priemskiyyy/shift-sqlite @priemskiyyy/shift-op-sqlite @op-engineering/op-sqlite
```

It peers on `@op-engineering/op-sqlite` 18 or 19, and on `@priemskiyyy/shift` and `@priemskiyyy/shift-sqlite` 0.1.

## Create a queue

```ts
import * as OPSQLite from "@op-engineering/op-sqlite";
import { opSqlite } from "@priemskiyyy/shift-op-sqlite";

export const queue = opSqlite({
  sdk: OPSQLite,
  database: { name: "shift.db" },
});
```

Pass `queue` to `new Shift({ queue, runtime, tasks, namespace })`. See [choosing a SQLite adapter](../../../docs/storage.md#choosing-a-sqlite-adapter).

## Options

| Option              | Type           | Description                                                              |
| ------------------- | -------------- | ------------------------------------------------------------------------ |
| `sdk`               | `OpSqliteLike` | The `@op-engineering/op-sqlite` module. Shift calls only `open`          |
| `database.name`     | `string`       | The database name                                                        |
| `database.location` | `string`       | Where the database lives, passed through to `open`. SDK default if unset |

## Behavior

- **Every session owns its connection.** `open` is called for every new connection, and the engine uses each one only for the queue and closes it. The adapter never closes a connection it did not open.
- **WAL depends on the engine that loaded.** `@op-engineering/op-sqlite` 18.2.5 vendors SQLite 3.53.4, and 19.1.1 vendors 3.55.0. Both contain the WAL reset fix, so the engine selects WAL. That is read from the SDK's vendored source. Confirm what a device really loaded in `jobs.storage.facts`, because a different build can load a different engine: see [storage and recovery](../../../docs/storage.md).
- **Only text, numbers and `null` cross the boundary.** A row holding anything else, such as a blob, fails with `PROTOCOL` instead of reaching the queue.
- **Commit semantics come from the engine.** Commands are atomic, a lost commit acknowledgement becomes the `unknown` answer, and a busy database fails once with the driver error as the `cause`. See the [engine's behavior](../sqlite).

## Tests

The adapter passes the shared conformance suite through a module shaped like op-sqlite over real `node:sqlite` connections, and a contract file type-checks the real SDK against `OpSqliteLike`. It also ran on an iPhone 12 Pro and a Samsung Galaxy A14: see [verification](../../../docs/verification.md#on-real-phones).

## License

MIT
