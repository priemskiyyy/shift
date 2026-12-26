# Shift

**Durable, typed jobs for React Native: stored before they are acknowledged, run only when the host allows it.**

Define a task once, enqueue jobs against it, and let Shift run them in the foreground or from a native callback. Work survives restarts with SQLite, handlers save checkpoints and continue after interruption, and every answer says what actually happened.

```ts
import { z } from "zod";
import { Shift, task } from "@priemskiyyy/shift";
import { createMockQueue, createMockRuntime } from "@priemskiyyy/shift/mock";

const jobs = new Shift({
  namespace: "example",
  runtime: createMockRuntime(),
  queue: createMockQueue(),
  tasks: {
    double: task({
      input: z.number(),
      output: z.number(),
      run: (input) => input * 2,
    }),
  },
});

const queued = await jobs.task("double").enqueue(21);

if (queued.status === "rejected") {
  console.log(queued.error.code); // for example "CAPACITY"
}

if (queued.status === "unknown") {
  // The commit may have happened: enqueue again with the same request id.
  await jobs.task("double").enqueue(21, { request: queued.request });
}

if (queued.status === "accepted") {
  await jobs.run();

  const finished = await queued.job.wait();

  if (finished.status === "ready" && finished.value.state === "succeeded") {
    console.log(finished.value.output); // 42, typed as number | null
  }
}

await jobs.dispose();
```

`createMockQueue()` and `createMockRuntime()` are for tests and demos. On a device, a SQLite queue adapter and the React Native runtime take their place: see [getting started](docs/getting-started.md).

## Why not a loop over AsyncStorage

- **Accepted means stored.** `enqueue()` answers `accepted` only after the queue committed the job, and it never throws for a runtime condition. A lost acknowledgement answers `unknown`, and enqueueing again with the same `request.id` recovers the original job.
- **Execution is authorized, not assumed.** A fenced lease authorizes each run, and a handler that lost its lease cannot checkpoint or settle. A lease protects queue state, not a remote effect, so handlers get a stable `effect.key` for idempotency.
- **Runs need permission.** Constructing, enqueueing, reading and observing start nothing. A foreground `start()` or `run()`, or a native callback, grants an opportunity.
- **Progress survives.** Typed checkpoints, yields and deferrals continue where they stopped, and a crash loop with no progress is quarantined.
- **Types follow the registry.** The registry key is the task identity, and a schema's output never changes what is stored.
- **No lock-in, no bundling.** Adapters import no SDK. You pass in the Expo or React Native modules you already use.

Shift has no recurrence, no exact wake schedule, no transactional outbox and no exactly-once remote execution.

## Packages

| Package                                                                             | What it is                                                                          |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| [`@priemskiyyy/shift`](packages/core)                                               | Tasks, the runtime, the mock queue, runtime and scheduler, and the adapter protocol |
| [`@priemskiyyy/shift-react`](packages/react)                                        | Provider and passive hooks for jobs, queries and storage status                     |
| [`@priemskiyyy/shift-devtools`](packages/devtools)                                  | A payload-free inspector model for a debug screen of your own                       |
| [`@priemskiyyy/shift-sqlite`](packages/adapters/sqlite)                             | The durable SQLite queue engine behind both device adapters                         |
| [`@priemskiyyy/shift-expo-sqlite`](packages/adapters/expo-sqlite)                   | The SQLite queue over `expo-sqlite`                                                 |
| [`@priemskiyyy/shift-op-sqlite`](packages/adapters/op-sqlite)                       | The SQLite queue over `@op-engineering/op-sqlite`, with WAL on its bundled SQLite   |
| [`@priemskiyyy/shift-expo-background-task`](packages/adapters/expo-background-task) | Native callbacks through Expo BackgroundTask                                        |
| [`@priemskiyyy/shift-react-native`](packages/adapters/react-native)                 | The React Native runtime: `AppState`, clocks, timers and abort controllers          |
| [`@priemskiyyy/shift-netinfo`](packages/adapters/netinfo)                           | Network evidence over `@react-native-community/netinfo`                             |

Every package is ESM only, side-effect free and typed. The core has two runtime dependencies: Zod for persisted records and Noble hashes for fingerprints. Task schemas use Standard Schema, so any compatible validator works.

## Documentation

- [Getting started](docs/getting-started.md), [tasks](docs/tasks.md), [recipes](docs/recipes.md) and [lifecycle](docs/lifecycle.md)
- [Ownership](docs/ownership.md), [storage](docs/storage.md) and [Expo setup](docs/expo.md)
- [Errors](docs/errors.md), [troubleshooting](docs/troubleshooting.md) and the [API reference](docs/api.md)
- [React](docs/react.md), [devtools](docs/devtools.md) and [testing](docs/testing.md)
- [Writing an adapter](docs/writing-an-adapter.md), the [architecture](docs/internals/architecture.md) and [verification](docs/verification.md)

## Status

Nothing is published yet, and the API may still change before the first release.

The core, the queue protocol and the SQLite engine are tested on a desktop, and the adapters are checked against fakes that are type-checked against the real SDKs. **Native device certification is pending:** no iOS or Android run of a background callback, an embedded SQLite engine or a restored database has been recorded. `compatibility.json` lists the ten required device records, all `not-run`, and a stable release tag is refused until they are verified. See [verification](docs/verification.md).

## Development

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm check:release
```

`pnpm check` builds every package, then runs the TypeScript, ESLint and Prettier checks, the lint-rule probes and the tests with coverage. `pnpm check:release` adds the packed-consumer checks, the Expo bundle, the documentation build, the documentation rules, the compilation of every documentation snippet, the release metadata check and the mutation tests. Use Node 22.18 or newer. See [CONTRIBUTING.md](CONTRIBUTING.md) for the layout and the code rules, [SUPPORT.md](SUPPORT.md) for what a bug report needs, and [RELEASING.md](RELEASING.md) for publication.

## License

[MIT](LICENSE)
