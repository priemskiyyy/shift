# @priemskiyyy/shift-expo-sqlite

Expo SQLite for Shift, over the `expo-sqlite` module your app already has. It maps the SDK onto the [`@priemskiyyy/shift-sqlite`](../sqlite) engine and opens a new dedicated connection for every session.

## Installation

```sh
npx expo install expo-sqlite
pnpm add @priemskiyyy/shift @priemskiyyy/shift-sqlite @priemskiyyy/shift-expo-sqlite
```

It peers on `expo-sqlite` 57 or 58 and on `@priemskiyyy/shift` and `@priemskiyyy/shift-sqlite` 0.1. Add `expo-sqlite` to the plugins of your Expo config and rebuild.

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
- **The journal follows the engine that actually loaded.** `expo-sqlite` 57.0.3 vendors SQLite 3.50.3, which predates the WAL reset fix, so the engine selects DELETE. `expo-sqlite` 58 vendors 3.53.3, which has the fix, so the engine selects WAL and converts the file when it opens it for the first time.
- **There is no way back from Expo SDK 58 to 57.** The jobs of an app on 57 are kept when it moves to 58. An app on 57 that opens the file afterwards gets `UNSUPPORTED_VERSION` and runs no job, so do not roll a release back over this step.
- **Read what a device really used.** `jobs.storage.facts` has the version and the journal: see [storage and recovery](../../../docs/storage.md). For WAL on Expo SDK 57, use [`@priemskiyyy/shift-op-sqlite`](../op-sqlite).
- **Commit semantics come from the engine.** Commands are atomic, a lost commit acknowledgement becomes the `unknown` answer, and a busy database fails once with the driver error as the `cause`. See the [engine's behavior](../sqlite).

## Tests

The adapter passes the shared conformance suite through a module shaped like `expo-sqlite` over real `node:sqlite` connections, once with the SQLite of `expo-sqlite` 57 and once with that of 58. A test checks the connection options, and a contract file type-checks the real SDK against `ExpoSqliteLike`. It also ran on an iPhone 12 Pro and a Samsung Galaxy A14 with both: see [verification](../../../docs/verification.md#on-real-phones).

## License

MIT
