import { readFile, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { stripVTControlCharacters } from "node:util";

// Focused semantic mutation probes run the same behavioral suites. Never leave
// a mutation in the checkout, including when a probe is interrupted or fails.
const probes = [
  {
    file: "packages/core/src/utils/internal/protocol/checkLease.ts",
    before: "current.fence !== token.fence",
    after: "false",
    tests: ["packages/core/src/utils/QueueSession.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/runtime/Runner.ts",
    before: "definition.owned && candidate.owner === null",
    after: "false",
    tests: ["packages/core/src/utils/Shift.authority.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/commands/submit.ts",
    before: "receipt.fingerprint !== submission.fingerprint",
    after: "false",
    tests: ["packages/core/src/mock/createMockQueue.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/protocol/checkAuthority.ts",
    before: "current.owner?.revision !== owner.revision",
    after: "false",
    tests: ["packages/core/src/mock/createMockQueue.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/runtime/migrate.ts",
    before: '!(error instanceof ShiftError) || error.code === "VALIDATION"',
    after: "true",
    tests: ["packages/core/src/utils/Shift.regressions.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/runtime/ExecutionScope.ts",
    before: "this.#timeout?.cancel();\n\n    await withinBudget(",
    after: "await withinBudget(",
    tests: ["packages/core/src/utils/Shift.regressions.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/runtime/Runner.ts",
    before: 'if (authorized.status === "stale") {',
    after: "if (false) {",
    tests: ["packages/core/src/utils/Shift.regressions.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/protocol/interruptJob.ts",
    before: "progress ? 0 : job.counts.noProgress + stall",
    after: "progress ? 0 : job.counts.noProgress",
    tests: ["packages/core/src/mock/createMockQueue.test.ts"],
  },
  {
    file: "packages/core/src/utils/QueueSession.ts",
    before: "after: request.after?.order === order ? request.after : null,",
    after: "after: null,",
    tests: ["packages/core/src/mock/createMockQueue.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/handles/prepareSubmission.ts",
    before: "fingerprint: fingerprint({ input })",
    after: "fingerprint: envelope",
    tests: ["packages/core/src/utils/Shift.regressions.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/json/captureJson.ts",
    before: 'key === "__proto__"',
    after: "false",
    tests: ["packages/core/src/utils/Shift.regressions.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/runtime/Runner.ts",
    before: "if (!this.#revived) {",
    after: "if (false) {",
    tests: ["packages/core/src/utils/Shift.revival.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/runtime/migrate.ts",
    before: '      job.lifecycle.state !== "quarantined"',
    after: "      true",
    tests: ["packages/core/src/utils/Shift.revival.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/runtime/reviveQuarantined.ts",
    before: "exhausted = last === undefined || jobs.length < REVIVAL_BATCH;",
    after: "exhausted = true;",
    tests: ["packages/core/src/utils/Shift.revival.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/commands/settle.ts",
    before: "progress: null,",
    after: "",
    tests: ["packages/core/src/utils/Shift.regressions.test.ts"],
  },
  {
    file: "packages/adapters/sqlite/src/utils/SqliteConnection.ts",
    before: "if (committing && !rolledBack && connection !== null) {",
    after: "if (committing && connection !== null) {",
    tests: ["packages/adapters/sqlite/src/sqlite.failure.test.ts"],
  },
  {
    file: "packages/adapters/sqlite/src/utils/SqliteConnection.ts",
    before:
      "await connection.execAsync(`PRAGMA busy_timeout = ${BUSY_TIMEOUT}`);",
    after: "",
    tests: ["packages/adapters/sqlite/src/sqlite.failure.test.ts"],
  },
  {
    file: "packages/adapters/sqlite/src/utils/SqliteConnection.ts",
    before: "try {\n          await assertSchemaVersion(connection);",
    after: "try {",
    tests: ["packages/adapters/sqlite/src/sqlite.compatibility.test.ts"],
  },
  {
    file: "packages/adapters/sqlite/src/utils/SqliteConnection.ts",
    before: "      await assertSchemaVersion(connection);\n\n      const facts",
    after: "      const facts",
    tests: ["packages/adapters/sqlite/src/sqlite.compatibility.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/commands/openNamespace.ts",
    before: 'if (outcome === "update") {',
    after: "if (false) {",
    tests: ["packages/core/src/utils/Shift.configuration.test.ts"],
  },
  {
    file: "packages/adapters/sqlite/src/utils/createTransaction.ts",
    before: "last === undefined || rows.length < limit",
    after: "true",
    tests: ["packages/adapters/sqlite/src/sqlite.failure.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/schema/jobSchema.ts",
    before: "timestamps: z.strictObject({",
    after: "timestamps: z.object({",
    tests: ["packages/adapters/sqlite/src/sqlite.unknownFields.test.ts"],
  },
  {
    file: "packages/core/src/utils/QueueSession.ts",
    before:
      "await this.readRevision().then(\n          (revision) => this.#publish(revision, UNKNOWN_CHANGE),\n          () => {},\n        );",
    after: "",
    tests: ["packages/adapters/sqlite/src/sqlite.failure.test.ts"],
  },
  {
    file: "packages/adapters/netinfo/src/utils/readNetInfoUnmetered.ts",
    before: 'typeof expensive !== "boolean"',
    after: "false",
    tests: ["packages/adapters/netinfo/src/mapping.world.test.ts"],
  },
  {
    file: "packages/adapters/netinfo/src/utils/readNetInfoUnmetered.ts",
    before: 'platform === "android"',
    after: "true",
    tests: ["packages/adapters/netinfo/src/mapping.world.test.ts"],
  },
  {
    file: "packages/adapters/netinfo/src/utils/readNetInfoEvidence.ts",
    before: 'state.type === "none" && state.isConnected === false',
    after: "state.isConnected === false",
    tests: ["packages/adapters/netinfo/src/mapping.world.test.ts"],
  },
  {
    file: "packages/adapters/netinfo/src/utils/readNetInfoEvidence.ts",
    before: 'profile.reachability === "probe" &&',
    after: "false &&",
    tests: ["packages/adapters/netinfo/src/mapping.world.test.ts"],
  },
  {
    file: "packages/adapters/react-native/src/utils/readAppState.ts",
    before: "!isAvailable ||",
    after: "false ||",
    tests: ["packages/adapters/react-native/src/reactNativeRuntime.test.ts"],
  },
  {
    file: "packages/adapters/react-native/src/utils/isAppStateStatus.ts",
    before: "Object.prototype.hasOwnProperty.call(APP_STATES, state)",
    after: "state in APP_STATES",
    tests: ["packages/adapters/react-native/src/reactNativeRuntime.test.ts"],
  },
  {
    file: "packages/adapters/react-native/src/utils/constants/appStates.ts",
    before: 'extension: "unknown"',
    after: 'extension: "background"',
    tests: ["packages/adapters/react-native/src/reactNativeRuntime.test.ts"],
  },
  {
    file: "packages/adapters/react-native/src/reactNativeRuntime.ts",
    before: "if (!appState.isAvailable) {",
    after: "if (false) {",
    tests: ["packages/adapters/react-native/src/reactNativeRuntime.test.ts"],
  },
  {
    file: "packages/core/src/utils/QueueSession.ts",
    before: "expires: advanceCounter(request.at, request.duration),",
    after: "expires: job.lifecycle.lease.expires,",
    tests: ["packages/core/src/mock/createMockQueue.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/commands/pruneJobs.ts",
    before: 'if (next.lifecycle.state === "succeeded") {',
    after: "if (false) {",
    tests: ["packages/core/src/mock/createMockQueue.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/commands/requestCancel.ts",
    before: "if (job.counts.execution > 0) {",
    after: "if (false) {",
    tests: ["packages/core/src/mock/createMockQueue.test.ts"],
  },
  {
    file: "packages/core/src/utils/QueueSession.ts",
    before: "request.at >= job.timestamps.expires",
    after: "false",
    tests: ["packages/core/src/mock/createMockQueue.test.ts"],
  },
  {
    file: "packages/adapters/sqlite/src/utils/createTransaction.ts",
    before: "AND lease_expires > ?",
    after: "AND ? IS NOT NULL",
    tests: ["packages/adapters/sqlite/src/conformance.test.ts"],
  },
  {
    file: "packages/adapters/sqlite/src/utils/createTransaction.ts",
    before:
      " ON CONFLICT(namespace,scope,key) DO UPDATE SET job=excluded.job,record=excluded.record",
    after: "",
    tests: ["packages/adapters/sqlite/src/conformance.test.ts"],
  },
  {
    file: "packages/adapters/sqlite/src/utils/getJobSelect.ts",
    before: 'where.push("task = ?");',
    after: 'where.push("? IS NOT NULL");',
    tests: ["packages/adapters/sqlite/src/conformance.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/commands/recover.ts",
    before: "owner.revision !== job.lifecycle.lease.owner?.revision",
    after: "false",
    tests: ["packages/core/src/mock/createMockQueue.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/commands/claim.ts",
    before: "job.timestamps.eligible > request.at",
    after: "false",
    tests: ["packages/core/src/mock/createMockQueue.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/commands/claim.ts",
    before: 'isFairnessClaim(namespace.claims) && request.order === "priority"',
    after: "false",
    tests: ["packages/core/src/mock/createMockQueue.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/commands/settle.ts",
    before: "failure > job.policy.retry.maxRetries",
    after: "false",
    tests: ["packages/core/src/mock/createMockQueue.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/commands/settle.ts",
    before: "eligible >= job.timestamps.expires",
    after: "false",
    tests: ["packages/core/src/mock/createMockQueue.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/runtime/Runner.ts",
    before:
      "await session.recover({\n      at: this.#queue.runtime.now(),\n      limit: RECOVERY_BATCH,\n    });",
    after: "",
    tests: ["packages/core/src/utils/Shift.authority.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/runtime/ExecutionScope.ts",
    before: "return session.observe((change) => {",
    after:
      "return ((_listener: (change: object) => void) => () => {})((change) => {",
    tests: ["packages/core/src/utils/Shift.authority.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/handles/prepareSubmission.ts",
    before: "definition.owned && owner === null",
    after: "false",
    tests: ["packages/core/src/utils/Shift.authority.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/tasks/createTaskContext.ts",
    before: "...(owned ? { owner } : {}),",
    after: "",
    tests: ["packages/core/src/utils/Shift.authority.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/handles/prepareSubmission.ts",
    before: "const scope = fingerprint({ task: id, owner });",
    after: "const scope = fingerprint({ task: id });",
    tests: ["packages/core/src/utils/Shift.authority.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/handles/QueryHandle.ts",
    before: "jobs.length === query.limit && last !== undefined",
    after: "false",
    tests: ["packages/core/src/utils/Shift.admission.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/runtime/Runner.ts",
    before: "return evidence[required] === true;",
    after: "return evidence.online === true;",
    tests: ["packages/core/src/utils/Shift.admission.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/runtime/classifyFailure.ts",
    before: "job.policy.retry.backoff.initial * 2 ** exponent",
    after: "job.policy.retry.backoff.initial",
    tests: ["packages/core/src/utils/Shift.retry.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/runtime/classifyFailure.ts",
    before: "Math.floor(runtime.random() * (base + 1))",
    after: "base",
    tests: ["packages/core/src/utils/Shift.retry.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/runtime/classifyFailure.ts",
    before: "outcome.retry = Math.max(jitter, retryAfter);",
    after: "outcome.retry = jitter;",
    tests: ["packages/core/src/utils/Shift.retry.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/handles/prepareSubmission.ts",
    before: "    effect: suppliedEffect,\n    input,\n",
    after: "    input,\n",
    tests: ["packages/core/src/utils/Shift.admission.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/handles/prepareSubmission.ts",
    before:
      "    policy,\n    timing: submission.timing,\n    dedupe: dedupeInput,\n  });",
    after: "    timing: submission.timing,\n    dedupe: dedupeInput,\n  });",
    tests: ["packages/core/src/utils/Shift.admission.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/handles/prepareSubmission.ts",
    before: "    timing: submission.timing,\n    dedupe: dedupeInput,\n  });",
    after: "    dedupe: dedupeInput,\n  });",
    tests: ["packages/core/src/utils/Shift.admission.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/handles/prepareSubmission.ts",
    before: "    timing: submission.timing,\n    dedupe: dedupeInput,\n  });",
    after: "    timing: submission.timing,\n  });",
    tests: ["packages/core/src/utils/Shift.admission.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/runtime/ExecutionScope.ts",
    before: "this.#heartbeat = this.#options.runtime.setTimer(() => {",
    after:
      "this.#heartbeat = this.#options.runtime.setTimer(() => {\n      if (true) {\n        return;\n      }\n",
    tests: ["packages/core/src/utils/Shift.authority.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/explanations/getCapacityBlockers.ts",
    before: 'blockers.push({ kind: "capacity", scope: "namespace" });',
    after: "",
    tests: ["packages/core/src/utils/Shift.lifecycle.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/scheduling/BackgroundController.ts",
    before: 'status: adapter === null ? "unconfigured" : "uninitialized",',
    after: 'status: "uninitialized",',
    tests: ["packages/core/src/utils/Shift.lifecycle.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/explanations/getForegroundBlockers.ts",
    before: 'return [{ kind: "foreground", reason: "stopped" }];',
    after: "return [];",
    tests: ["packages/core/src/utils/Shift.lifecycle.test.ts"],
  },
  {
    file: "packages/adapters/expo-background-task/src/utils/createTaskCallback.ts",
    before: 'current.diagnostic("NATIVE_EVENT_FAILED");',
    after: "",
    tests: [
      "packages/adapters/expo-background-task/src/expoBackgroundTask.test.ts",
    ],
  },
  {
    file: "packages/adapters/expo-background-task/src/utils/createTaskCallback.ts",
    before: 'current.diagnostic("NATIVE_SERVICE_FAILED");',
    after: "",
    tests: [
      "packages/adapters/expo-background-task/src/expoBackgroundTask.test.ts",
    ],
  },
  {
    file: "packages/adapters/expo-background-task/src/utils/createTaskCallback.ts",
    before: 'current.diagnostic("NATIVE_EXPIRATION_UNAVAILABLE");',
    after: "",
    tests: [
      "packages/adapters/expo-background-task/src/expoBackgroundTask.test.ts",
    ],
  },
  {
    file: "packages/adapters/expo-background-task/src/utils/reconcileTask.ts",
    before: "if (observed.registered && observed.interval !== interval) {",
    after: "if (false) {",
    tests: [
      "packages/adapters/expo-background-task/src/expoBackgroundTask.test.ts",
    ],
  },
  {
    file: "packages/adapters/expo-background-task/src/utils/reconcileTask.ts",
    before: "intent.signature !== signature ||",
    after: "false ||",
    tests: [
      "packages/adapters/expo-background-task/src/expoBackgroundTask.test.ts",
    ],
  },
  {
    file: "packages/adapters/expo-background-task/src/utils/createTaskCallback.ts",
    before: '(error.code === "INTERRUPTED" || error.code === "TIMEOUT")',
    after: 'error.code === "INTERRUPTED"',
    tests: [
      "packages/adapters/expo-background-task/src/expoBackgroundTask.test.ts",
    ],
  },
  {
    file: "packages/core/src/utils/internal/runtime/classifyFailure.ts",
    before: "durationSchema.safeParse(error.retryAfter)",
    after: "durationSchema.parse(error.retryAfter)",
    tests: ["packages/core/src/utils/Shift.retry.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/protocol/delayFrom.ts",
    before: "Math.min(Number.MAX_SAFE_INTEGER, at + delay)",
    after: "at + delay",
    tests: ["packages/core/src/utils/Shift.retry.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/runtime/ExecutionScope.ts",
    before: "stalled: !ended",
    after: "stalled: false",
    tests: ["packages/core/src/utils/Shift.regressions.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/runtime/readRefusal.ts",
    before: "flow.rescan = true;",
    after: "",
    tests: ["packages/core/src/utils/Shift.runtime.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/runtime/readRefusal.ts",
    before: "flow.stop = true;",
    after: "",
    tests: ["packages/core/src/utils/Shift.regressions.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/scheduling/BackgroundController.ts",
    before:
      "if (this.#adapter === null) {\n      return this.#state.get();\n    }",
    after: "",
    tests: ["packages/core/src/utils/Shift.lifecycle.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/handles/JobHandle.ts",
    before: "wait = async (",
    after: "wait = (",
    tests: ["packages/core/src/utils/Shift.lifecycle.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/commands/migrateJob.ts",
    before: "policy: { ...request.policy, priority: job.policy.priority },",
    after: "",
    tests: ["packages/core/src/utils/Shift.runtime.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/tasks/assertMigrations.ts",
    before: "number >= version",
    after: "false",
    tests: ["packages/core/src/utils/Shift.runtime.test.ts"],
  },
  {
    file: "packages/core/src/utils/QueueSession.ts",
    before: "Promise<MutationResult<RunningJob>> =>\n    this.#read(",
    after: "Promise<MutationResult<RunningJob>> =>\n    this.#transaction(",
    tests: ["packages/adapters/sqlite/src/sqlite.failure.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/commands/settle.ts",
    before:
      "eligible: delayFrom(at, Math.max(MINIMUM_REQUEUE_DELAY, outcome.delay)),",
    after: "eligible: delayFrom(at, outcome.delay),",
    tests: ["packages/core/src/mock/createMockQueue.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/commands/settle.ts",
    before: "owner.revision !== job.lifecycle.lease.owner?.revision",
    after: "false",
    tests: ["packages/core/src/mock/createMockQueue.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/commands/openNamespace.ts",
    before: "...stored.configuration,",
    after: "...request.configuration,",
    tests: ["packages/core/src/utils/Shift.hardening.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/protocol/interruptJob.ts",
    before: "job.checkpoint.revision !== job.checkpoint.claimed",
    after: "job.checkpoint.revision > 0",
    tests: ["packages/core/src/mock/createMockQueue.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/commands/settle.ts",
    before: "eligible >= job.timestamps.expires",
    after: "eligible > job.timestamps.expires",
    tests: ["packages/core/src/mock/createMockQueue.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/tasks/getTaskPolicy.ts",
    before: "? DEFAULT_RETRY_INITIAL",
    after: "? 4000",
    tests: ["packages/core/src/utils/Shift.hardening.test.ts"],
  },
  {
    file: "packages/core/src/utils/internal/tasks/createTaskContext.ts",
    before: "return Object.freeze({",
    after: "return ({",
    tests: ["packages/core/src/utils/Shift.hardening.test.ts"],
  },
  {
    file: "packages/adapters/sqlite/src/utils/createTransaction.ts",
    before: "AND state IN ('queued','blocked','running','quarantined')",
    after: "AND state IN ('queued','blocked','running')",
    tests: ["packages/adapters/sqlite/src/conformance.test.ts"],
  },
  {
    file: "packages/adapters/sqlite/src/utils/applyConnectionSettings.ts",
    before: 'journal === "delete" ? SYNCHRONOUS_EXTRA : SYNCHRONOUS_FULL',
    after: 'journal === "delete" ? SYNCHRONOUS_EXTRA : 1',
    tests: ["packages/adapters/sqlite/src/sqlite.hardening.test.ts"],
  },
  {
    file: "packages/adapters/react-native/src/utils/readAppState.ts",
    before: "!isAppStateStatus(currentState)",
    after: "false",
    tests: ["packages/adapters/react-native/src/reactNativeRuntime.test.ts"],
  },
  {
    file: "packages/adapters/react-native/src/reactNativeRuntime.ts",
    before: "subscription?.remove()",
    after: "subscription.remove()",
    tests: ["packages/adapters/react-native/src/reactNativeRuntime.test.ts"],
  },
  {
    file: "packages/adapters/expo-sqlite/src/expoSqlite.ts",
    before: "database.directory,",
    after: "undefined,",
    tests: ["packages/adapters/expo-sqlite/src/expoSqlite.test.ts"],
  },
  {
    file: "packages/react/src/hooks/internal/useStore.ts",
    before: "observable.get, server)",
    after: "observable.get, observable.get)",
    tests: ["packages/react/src/hooks/ssr.server.test.tsx"],
  },
  {
    file: "packages/core/src/utils/internal/options/toTimerMilliseconds.ts",
    before: "if (milliseconds > TIMER_LIMIT) {",
    after: "if (false) {",
    tests: ["packages/core/src/utils/Shift.timers.test.ts"],
  },
];

let detected = 0;

for (const probe of probes) {
  const url = new URL(`../${probe.file}`, import.meta.url);
  const original = await readFile(url, "utf8");

  if (!original.includes(probe.before)) {
    throw new Error(`The mutation target moved: ${probe.file}`);
  }

  try {
    await writeFile(url, original.replace(probe.before, probe.after));

    let failed = false;

    try {
      execFileSync("pnpm", ["exec", "vitest", "run", ...probe.tests], {
        stdio: "pipe",
      });
    } catch (error) {
      // CI colors Vitest's summary, which would hide "Tests 2 failed" from the match below.
      const output = stripVTControlCharacters(
        String(error.stdout ?? "") + String(error.stderr ?? ""),
      );

      // Only a failed assertion counts: a mutant that merely breaks compilation proves nothing.
      if (!/Tests\s+\d+ failed/.test(output)) {
        throw error;
      }

      failed = true;
    }

    if (!failed) {
      throw new Error(
        `A safety mutation survived: ${probe.file}: ${probe.before.split("\n")[0]}`,
      );
    }

    detected += 1;
  } finally {
    await writeFile(url, original);
  }
}

console.log(`${detected} safety mutations detected by behavioral tests.`);
