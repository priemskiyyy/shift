// A separate Node process that drives a real Shift over a real SQLite file, so a
// test can SIGKILL it at a chosen point. It imports the built packages.
import { randomUUID } from "node:crypto";
import { appendFileSync, mkdirSync, readdirSync, rmdirSync } from "node:fs";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { DatabaseSync } from "node:sqlite";
import { clearTimeout, setImmediate, setTimeout } from "node:timers";

const [mode, path, journal, extra] = process.argv.slice(2);
const options = JSON.parse(extra ?? "{}");
const { Shift, task } = await import(options.core);
const { sqlite } = await import(options.sqlite);

const send = (message) => process.send(message);
const hang = () => new Promise(() => {});
let commits = 0;
let armed = false;
const waits = [];

// SQLite's lock is not fair, so one of several processes may wait in vain, but never for less than the busy timeout.
const hasWaitedInVain = () => {
  const recent = waits.splice(0);

  return (
    recent.length > 0 && recent.every((wait) => wait >= options.busyTimeout)
  );
};

const open = async () => {
  const database = new DatabaseSync(path);

  return {
    execAsync: async (sql) => {
      if (sql === "COMMIT" && armed) {
        commits += 1;

        if (options.hangCommit === commits && options.phase === "before") {
          send({ type: "at-commit" });
          await hang();
        }

        database.exec(sql);

        if (options.hangCommit === commits && options.phase === "after") {
          send({ type: "committed" });
          await hang();
        }

        return;
      }

      const since = performance.now();

      try {
        database.exec(sql);
      } catch (error) {
        if (error.message.includes("locked")) {
          waits.push(performance.now() - since);
        }

        throw error;
      }
    },
    runAsync: async (sql, parameters) => ({
      changes: Number(database.prepare(sql).run(...parameters).changes),
    }),
    getFirstAsync: async (sql, parameters = []) => {
      // The journal follows the source that the engine reports, as on a device.
      if (sql.startsWith("SELECT sqlite_version()")) {
        return journal === "wal"
          ? {
              version: "3.53.4",
              source: `2026-07-24 19:02:57 ${"0".repeat(64)}`,
            }
          : {
              version: "3.50.3",
              source: `2025-07-17 13:25:10 ${"0".repeat(64)}`,
            };
      }

      return database.prepare(sql).get(...parameters) ?? null;
    },
    getAllAsync: async (sql, parameters = []) =>
      database.prepare(sql).all(...parameters),
    closeAsync: async () => database.close(),
  };
};

const runtime = {
  appState: () => "active",
  subscribeAppState: () => () => {},
  now: () => Date.now(),
  monotonic: () => performance.now(),
  randomUUID: () => randomUUID(),
  random: () => Math.random(),
  createAbortController: () => new globalThis.AbortController(),
  setTimer: (callback, milliseconds) => {
    const timer = setTimeout(callback, milliseconds);

    return { cancel: () => clearTimeout(timer) };
  },
  yieldToHost: () => new Promise((resolve) => setImmediate(resolve)),
};

const sleep = (milliseconds) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

const jobs = new Shift({
  namespace: "process",
  runtime,
  queue: sqlite({ kind: "node-sqlite", open }),
  limits: { concurrency: options.concurrency ?? 1, capacity: 100_000 },
  tasks: {
    work: task({
      run: async (_input, context) => {
        if (mode === "run-hang") {
          send({ type: "started", job: context.job.id });
          await hang();
        }

        if (mode === "worker") {
          const slot = join(
            options.directory,
            "running",
            `${process.pid}-${context.job.id}`,
          );

          mkdirSync(slot);

          const running = readdirSync(
            join(options.directory, "running"),
          ).length;

          appendFileSync(
            join(options.directory, `executions-${process.pid}.log`),
            `${context.job.id} ${running}\n`,
          );
          await sleep(2);
          rmdirSync(slot);
        }
      },
    }),
  },
});

if (mode === "enqueue-loop") {
  await jobs.ready();
  send({ type: "ready" });

  for (let index = 0; ; index += 1) {
    const answer = await jobs
      .task("work")
      .enqueue({ request: { id: `r${index}` } });

    send({
      type: "answer",
      request: `r${index}`,
      status: answer.status,
      job: answer.status === "accepted" ? answer.job.id : null,
    });
  }
}

if (mode === "commit-hang") {
  await jobs.ready();
  armed = true;
  await jobs.task("work").enqueue({ request: { id: "hung" } });
  send({ type: "returned" });
}

if (mode === "run-hang") {
  await jobs.ready();

  const answer = await jobs.task("work").enqueue({ request: { id: "w" } });

  send({ type: "enqueued", job: answer.job.id });
  await jobs.run({ budget: { seconds: 60 } });
}

if (mode === "worker") {
  await jobs.ready();
  send({ type: "ready" });
  await new Promise((resolve) => process.once("message", resolve));

  let idle = 0;
  let started = 0;
  const failures = [];

  while (idle < 3) {
    try {
      const report = await jobs.run({ budget: { seconds: 10 } });

      started += report.started;
      idle = report.started === 0 ? idle + 1 : 0;

      if (report.infrastructure > 0 && !hasWaitedInVain()) {
        failures.push(`infrastructure:${report.infrastructure}`);
      }

      if (report.started === 0) {
        await sleep(20);
      }
    } catch (error) {
      if (!hasWaitedInVain()) {
        failures.push(
          `${error.code ?? "?"}:${error.cause?.message ?? error.message}`,
        );
      }

      await sleep(20);
    }
  }

  await jobs.dispose();
  send({ type: "done", started, failures: failures.join("|") });
  process.exit(0);
}
