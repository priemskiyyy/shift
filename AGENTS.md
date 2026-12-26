# Agent guide

Shift is a durable, typed job queue for React Native, with adapters for storage, scheduling, network evidence and the host runtime. Before changing code, read `CONTRIBUTING.md` for layout, style and the adapter rules, `docs/internals/architecture.md` for the owners and invariants, `docs/ownership.md` and `docs/storage.md` for the promises, and the tests beside the file you touch. Where this file and `CONTRIBUTING.md` differ, `CONTRIBUTING.md` wins.

- The model: a job is stored, an execution is authorized, an opportunity is granted by the host. The three never collapse into one. `QueueSession` owns every queue rule, a queue adapter supplies only the transaction, and `Runner` and `ExecutionScope` own what runs.
- The promises that hurt most when they break: an accepted job is never lost, a job of a signed-out owner never runs, `unknown` is answered when nobody can know and `rejected` only when nothing was stored, a late execution cannot write, and nothing runs while the host does not allow it.
- Application code never runs inside a database transaction. A lease protects the queue and not a remote server, so no text may promise an effect that happens once.
- Every write goes through a command in `src/utils/internal/commands`. Ask of each change: what if the process dies right before it, and right after it?
- An error that Shift reports can make an application act at once. Ask what happens when it does so every time and the backend stays broken, and count the attempts.
- A fake is modelled on a named version of its SDK. Read that source in `node_modules`, the native part too, before you change an adapter or its fake.
- A public name, type or answer changes only when the owner says so, also to fix a bug. Write the question down, with what you recommend.
- Style: `CONTRIBUTING.md` has the rules, ESLint enforces what it can, and no inline comment switches a rule off. Easy to miss: no `as`, no `unknown`, no `readonly`, no `switch`, no logical assignment, no returned ternary, one arrow function per file, time and timers only through the runtime, and comments only for what the code cannot say.
- Watch a new test fail before you trust it. When the implementation came first, break it on purpose. A mistake worth remembering goes into `scripts/mutants.mjs`.
- `docs/verification.md` and `compatibility.json` say what never ran. Move a line from there only when it really ran, and never call a fake, a desktop SQLite or a simulator a device.
- Use plain punctuation and no em dashes in code, comments, prose and commit messages, and never add an attribution trailer or footer.
- Verify with `pnpm check`, and read its output. Do not commit, push or publish unless asked.
