# @priemskiyyy/shift-expo-sqlite

Expo SQLite for Shift, over the `expo-sqlite` module your app already has. It maps the SDK onto the [`@priemskiyyy/shift-sqlite`](../sqlite) engine and opens a new dedicated connection for every session.

## Installation

```sh
npx expo install expo-sqlite
pnpm add @priemskiyyy/shift @priemskiyyy/shift-sqlite @priemskiyyy/shift-expo-sqlite
```

It peers on `expo-sqlite` 57 and on `@priemskiyyy/shift` and `@priemskiyyy/shift-sqlite` 0.1. Add `expo-sqlite` to the plugins of your Expo config and rebuild.

## Create a queue

```ts
import * as SQLite from "expo-sqlite";
import { expoSqlite } from "@priemskiyyy/shift-expo-sqlite";

export const queue = expoSqlite({
  sdk: SQLite,
  database: { name: "shift.db" },
});
```

Pass `queue` to `new Shift({ queue, runtime, tasks, namespace })`. See the [Expo setup](../../../docs/expo.md) for the rest.

## Options

| Option     | Type                                   | Description                                                                                                                             |
| ---------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `sdk`      | `ExpoSqliteLike`                       | The `expo-sqlite` module. Shift calls only `openDatabaseAsync(name, { useNewConnection: true }, directory)`                             |
| `database` | `{ name: string; directory?: string }` | The database file and, optionally, its directory (defaults to expo-sqlite's own `SQLite` directory). Copied when the adapter is created |

## Behavior

- **Every session owns its connection.** Shift opens a new dedicated connection, uses it only for the queue, and closes it. The adapter never closes a connection it did not open.
- **The journal follows the engine that actually loaded.** The pinned `expo-sqlite` 57.0.3 vendors SQLite 3.50.3, which predates the WAL reset fix, so the engine selects DELETE. An existing WAL database is refused there with `UNSUPPORTED_VERSION`. Read `jobs.storage.facts` for the version and journal a device really used: see [storage and recovery](../../../docs/storage.md). For WAL on a device, use [`@priemskiyyy/shift-op-sqlite`](../op-sqlite).
- **Commit semantics come from the engine.** Commands are atomic, a lost commit acknowledgement becomes the `unknown` answer, and a busy database fails once with the driver error as the `cause`. See the [engine's behavior](../sqlite).

## Tests

The adapter passes the shared conformance suite through a module shaped like `expo-sqlite` over real `node:sqlite` connections that report SQLite 3.50.3. A test checks the connection options, and a contract file type-checks the real SDK against `ExpoSqliteLike`. The mapping is checked, not the device: the adapter has not run on one, and native certification is pending: see [verification](../../../docs/verification.md).

## License

MIT
