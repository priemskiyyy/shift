# Contributing

Use Node 22.18 or newer and the pnpm version in `package.json`. Run `pnpm install --frozen-lockfile`, then `pnpm check` before submitting a change, and read its output. `pnpm check` builds every package, runs the unit tests with coverage, then TypeScript 6 and 7, ESLint, the lint-rule probes, the inferred-`any` scan and Prettier side by side, and ends with one line that says whether all of them passed. `pnpm check:release` adds the packed-consumer check, the Expo bundles, the documentation build and its checks, the compiled documentation snippets, the release metadata and the mutation tests. Run `pnpm test:examples` after changing an example, and `pnpm test:mutation` after changing a guard its probes remove. `ASSAY_CANON=<checkout> pnpm lint:canon` checks the owner's own ESLint rules, which are private, so it runs in no workflow. A rule that does not fit has its reason in `scripts/lint-canon.mjs`.

The core owns task validation, eligibility, execution, retries, ownership and observation. Queue adapters own transactional storage. Scheduler adapters own native callback transport and registration. SDKs are passed by the application. The SQLite engine closes the dedicated connection its driver adapter opened; no other adapter closes an SDK object. Do not widen support claims from a successful mock or desktop driver run: see [verification](docs/verification.md) for release evidence requirements.

## Layout

- `packages/core`: the runtime, published as `@priemskiyyy/shift` with the `./mock`, `./testing` and `./adapter` subpaths.
- `packages/react`: the React binding, which holds no logic. `packages/devtools`: a passive snapshot of the newest jobs, the scheduler and the diagnostics.
- `packages/adapters/*`: one package per provider, published as `@priemskiyyy/shift-<name>`. Packages share nothing privately.
- `packages/core/skills`: what a coding agent reads when it uses Shift or writes an adapter. It ships in the package through [TanStack Intent](https://tanstack.com/intent), and `_artifacts/` holds its map. `pnpm lint:skills` validates both and `pnpm verify:snippets` compiles every example. Change a skill together with the behavior it describes. `pnpm exec intent maintainer review` records in `.intent/review-state.json` that somebody looked at a change. Record it at a commit of `main`, or name one with `--base`: a merge by rebase gives the commits of a branch new ids, and the review fails when the `baseline` of that file is gone.
- `evals/`: a ticket for an agent that has never seen this repository, with and without the skills. `pnpm test:evals` proves that it can be solved.
- `examples/*`: Shift Dispatch, an Expo app with its shared domain and a Playwright tour.
- `docs/`: the VitePress site. `scripts/`: the repository checks. `verify-lint-rules.mjs` lints probes with the real ESLint config and proves every rule, `verify-no-any.mjs` fails on a name, a type or an answer that TypeScript inferred as `any`, `mutants.mjs` lists the mistakes that a test has to notice, and `mutate.mjs` plants them, only in what Vitest loads, and fails if the tests stay green. `tools/typescript-7`: the TypeScript that runs beside the one in `package.json`.

Runtime owners and helpers live in `src/utils/`, shared helpers in `src/utils/common/`, constants in `src/utils/constants/<topic>.ts` as UPPER_SNAKE values, and public types in `src/types/`, one type per file. Internal contracts belong in each folder's `internal/` directory, so `src/types/internal/` holds the types no consumer sees and `src/utils/internal/<topic>/` the machinery no consumer may import. The core's mock storage and test clock live in `src/mock/` and the conformance suite in `src/testing/`. Typecheck-only expectations sit beside their sources as `*.contracts.ts`.

Package roots export the supported public API explicitly, one export per line and no `export *`, runtime names first and types after a blank line. The entry points are `src/index.ts` and the core's `src/mock.ts`, `src/testing.ts` and `src/adapter.ts`. `src/index.test.ts` pins each entry's runtime names with `Object.keys`. Every `exports` entry is `types`, then `import`, then `default`, with `import` and `default` on the same ESM file.

## Code

ESLint enforces every rule it can check, and `pnpm test:lint` proves each one with a probe it must reject and, where a rule has exceptions, one it must allow. Change a rule and its probes together.

- **ESLint**: `type` over `interface`, no `enum`, `switch`, `any`, `unknown`, `as` (including `as const`), angle-bracket assertions, non-null `!`, `void` operator, `??=`, `||=`, `&&=`, `readonly` in any form, `export *`, relative imports, re-exports outside the entry points, `.filter().map()` and `.map().filter()`, a ternary as a return value, or a constructor conversion (`Number()`, `String()`, `Boolean()`, `BigInt()`, `Object()`, called or passed as a callback: parse with `Number.parseInt`, format with `toString()`, compare for a boolean); `curly: all`; `no-else-return`; `consistent-type-imports`; no inline ESLint configuration; a blank line between class members and around declarations, blocks and returns; React Native's missing `AbortSignal` members and Hermes' missing `structuredClone`, `toSorted` and `Object.groupBy`; clock, timer and `Math.random` uses outside the injected runtime; host globals in the core; runtime imports of provider SDKs and test runners in package sources.
- **Comments**: none, except a provider quirk or a reason the code cannot say, in one line. Public exports carry a JSDoc of one or two sentences and an `@example` in a fenced `ts` block; a field whose contract its name cannot say carries a one-line JSDoc; a constant carries a one-line JSDoc naming the fact and its unit.
- **Code**: early returns and no `else` after a return; exhaustive dispatch closed by `assertUnreachable` or a `satisfies Record<...>` table; helpers named for what they return or do; arrow functions exported one per file; classes only for stateful owners, with `#private` fields and public members as arrow fields; no default exports; `src/...` imports inside a package; grouped options; generics prefixed with `T`; an import block of packages, a blank line, then `src/` imports with types first, sorted by path; published data frozen at runtime. No runtime check for what the contract or the types already guarantee: only what no type can say (ranges, grammar, values from outside) is checked, once, at its boundary.
- **Data**: a lifecycle discriminates on `state`, an answer on `status`, a payload on `kind`. Public discriminant values are lowercase and kebab. Error codes are UPPER_SNAKE. Published data uses `T | null`; inputs use optional fields. Time is epoch milliseconds and durations are milliseconds. Related values are objects: `job.id`, `task.version`, `execution.id`, `counts.failure` and `timestamps.eligible`.
- **Prose**: no em dashes anywhere, no agent names, no generated-by footers or attribution trailers.

Shift never throws into its host at runtime. The only synchronous throws are `ShiftError` for options that cannot work, built as `new ShiftError({ code, message, cause })`. A runtime condition such as a full queue is an answer: `enqueue` returns `accepted`, `rejected` or `unknown`, and handles created after disposal report a `disposed` snapshot.

Two focused dependencies are intentional, both with caret ranges so a consumer keeps one copy: Zod parses persisted protocol records and derives their TypeScript contracts, and Noble hashes supplies portable SHA-256. Noon reads durations. It is a `devDependency` that tsdown bundles, so nobody has to install it. Application task validators use Standard Schema, independently of Zod. Core has no provider, React, React Native, browser or Node runtime dependency. Every other package has no runtime dependency.

## Adapters

A queue adapter supplies a `QueueDatabase` and ends its `open` with `QueueSession.open`; a scheduler adapter implements `define`. The rules:

1. **The factory is cold.** Creating an adapter calls nothing. Storage opens in `queue.open`, and a scheduler registers only when `background.enable()` or `refresh()` reconciles it.
2. **Take what the application set up.** An SDK adapter's option is `sdk`, typed structurally as `<Name>Like`, naming only what the adapter calls. A second module is named by its role, such as `taskManager`. Never import the provider at runtime. A typecheck-only `<factory>.contracts.ts` proves the real SDK fits with `expectTypeOf<typeof Sdk>().toExtend<Like>()` and that a wrong object does not.
3. **Copy options at construction.** Later mutation of the caller's object must not change a live adapter.
4. **Own only what you open.** An adapter never closes a client or module the application passed in.
5. **Keep unknown unknown.** Report `"unknown"` when the SDK cannot tell. Never promote it to `true` or `false`.
6. **Use the runtime, not the host.** Time, timers, randomness, identifiers and abort controllers come from `ShiftRuntime` or from the host passed to `define`.

Every adapter package has this layout:

```text
packages/adapters/<name>/
  LICENSE  README.md  package.json  tsconfig.json  tsdown.config.ts
  src/index.ts                     the factories and the public types, nothing else
  src/<factory>.ts                 the factory; every helper with logic lives in src/utils/
  src/<factory>.test.ts            mapping, coldness, errors
  src/<factory>.contracts.ts       typecheck only, against the real SDK
  src/conformance.test.ts          testQueueAdapter from @priemskiyyy/shift/testing
  src/index.test.ts                expect(Object.keys(api).sort()).toEqual([...])
  src/fake<Sdk>.fixture.ts         an in-process fake modelled on a named SDK version
  src/types/<Name>Options.ts       one type per file, next to <Name>Like.ts
  src/utils/                       one arrow per file, and utils/constants/<topic>.ts
```

A README follows the order Installation, Create a queue (or scheduler), Options, Behavior, Tests and License.

## Testing

Tests live beside their implementation, use flat `test()` calls named as invariants, held promises or the manual runtime instead of sleeps, and exercise public behavior. Run a new test against a deliberately broken implementation and watch it fail before trusting it. Queue adapters pass `testQueueAdapter`, over real SQLite connections where the engine is SQLite.

The laws say what stays true in every story, and are written from the docs and never from the code. `packages/adapters/sqlite/src/laws` compares the storage with a table of jobs in memory after every act, over the mock queue and over real SQLite in both journals. `packages/core/src/laws` lets two processes race over one storage. When a law fails, look at its shortest story by hand first, because a wrong model fails the same way as a wrong library. `pnpm attack` plays them longest, kills real processes and plants every mistake. It takes minutes, needs [Bun](https://bun.sh) for the random races, and runs every night. `pnpm attack races` runs one of them.

A mistake that a test has to notice goes into `scripts/mutants.mjs`, one for each branch of new code. One that only makes a test hang is not noticed: give the test an assertion. Native delivery has separate evidence: see [verification](docs/verification.md).
