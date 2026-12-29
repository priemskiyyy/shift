# Getting help

Start with [getting started](docs/getting-started.md), [troubleshooting](docs/troubleshooting.md), the [errors guide](docs/errors.md) and [verification](docs/verification.md), which says what has and has not been exercised. Each package has its own README under [packages](packages) and [packages/adapters](packages/adapters). [Devtools](docs/devtools.md) and `await job.explain()` show why a job is or is not running.

For a bug report, include:

- The smallest example that reproduces the issue, ideally over `createMockRuntime()`, `createMockQueue()` and `createMockScheduler()` from `@priemskiyyy/shift/mock`.
- The versions of every `@priemskiyyy/shift` package, of the SDKs involved (Expo, React Native, `expo-sqlite` or `op-sqlite`, `expo-background-task`, Reach, NetInfo, React) and of Node, and the platform and OS version.
- The Shift options involved: the queue adapter, `limits`, `network`, `scheduler`, `installation`, and the task options that matter, such as `retry`, `owned`, `constraints` and `timeout`.
- The job view: `state`, `counts`, `timestamps`, `effect.outcome` and `error.code`, from `job.get()` or `await job.read()`.
- `await job.explain()`, which lists the blockers and the lease, and `jobs.diagnostics.get()` for the events around the problem.
- For SQLite, `jobs.storage.facts`: the SQLite version, the journal and the synchronous level the device actually used.
- For native scheduling, `jobs.background.status.get()`, and whether the problem happened in the foreground, in a native callback, or across a restart.

Use [GitHub issues](https://github.com/priemskiyyy/shift/issues) for reproducible bugs and feature requests. Report a security issue privately instead, as [SECURITY.md](SECURITY.md) describes. Job inputs, checkpoints and results are stored in plaintext, so do not attach a database file, and remove personal data from examples and logs. Diagnostics and the devtools snapshot carry no payloads, so they are safe to share as they are.

## What is supported

- The SDK versions pinned in [compatibility.json](compatibility.json), within the peer ranges each package declares.
- Development on Node 22.18 or newer. CI runs the suite on Node 22.18 and Node 24.
- Expo development builds and production-like device builds. Expo Go is not an environment for background execution.

Shift ran on two phones, an iPhone 12 Pro and a Samsung Galaxy A14. The [verification page](docs/verification.md#on-real-phones) says what was seen there, and no other phone was tried. Nothing is promised about how often a system wakes an app. If a callback never arrives on a device, check the provider's own behavior first: Shift does not control when the operating system wakes the app, and a missing native wake is not by itself a bug.

If a job ran twice or a remote effect repeated, check `context.effect.key` first. A lease protects the queue's state and not a remote server, so the backend must treat the key as an idempotency key.

See [CONTRIBUTING.md](CONTRIBUTING.md) to run the test suites or propose a change.
