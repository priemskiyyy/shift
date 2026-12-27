import type { ChildProcess } from "node:child_process";
import { Shift, task } from "@priemskiyyy/shift";
import { createMockRuntime, accepted } from "@priemskiyyy/shift/mock";
import { fork } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

import type { NodeSqliteSdk } from "src/fakeNodeSqlite.fixture";
import {
  deleteSqlite,
  nodeSqlite,
  nodeSqliteQueue,
  walSqlite,
} from "src/fakeNodeSqlite.fixture";
import { BUSY_TIMEOUT } from "src/utils/constants/settings";

// The child imports the built packages: run `pnpm build` first.
const child = fileURLToPath(
  new URL("processChild.fixture.mjs", import.meta.url),
);

const built = {
  core: new URL("../../../core/dist/index.js", import.meta.url).href,
  sqlite: new URL("../dist/index.js", import.meta.url).href,
};

type Message = { type: string; [key: string]: string | number | null };

const journals = { wal: walSqlite, delete: deleteSqlite } satisfies Record<
  string,
  NodeSqliteSdk
>;

const JOURNALS: ("wal" | "delete")[] = ["wal", "delete"];

const directory = async (operation: (path: string) => Promise<void>) => {
  const root = await mkdtemp(join(tmpdir(), "shift-process-"));

  try {
    await operation(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
};

const start = (
  mode: string,
  path: string,
  journal: "wal" | "delete",
  options: Record<string, string | number> = {},
) => {
  const process = fork(
    child,
    [mode, path, journal, JSON.stringify({ ...built, ...options })],
    { stdio: ["ignore", "ignore", "pipe", "ipc"] },
  );

  let stderr = "";

  process.stderr?.on("data", (chunk: Buffer) => {
    stderr += chunk.toString();
  });

  const messages: Message[] = [];

  const waiters: { type: string; resolve: (message: Message) => void }[] = [];

  process.on("message", (message: Message) => {
    messages.push(message);

    for (const waiter of [...waiters]) {
      if (waiter.type === message.type) {
        waiters.splice(waiters.indexOf(waiter), 1);
        waiter.resolve(message);
      }
    }
  });

  const next = (type: string) =>
    new Promise<Message>((resolve, reject) => {
      waiters.push({ type, resolve });
      process.once("exit", (code) =>
        reject(
          new Error(`Child exited (${code}) waiting for ${type}: ${stderr}`),
        ),
      );
    });

  return { process, messages, next, stderr: () => stderr };
};

const kill = async (process: ChildProcess) => {
  if (process.exitCode !== null || process.signalCode !== null) {
    return;
  }

  process.kill("SIGKILL");
  await once(process, "exit");
};

const inspect = async (path: string, journal: "wal" | "delete") => {
  const connection = await nodeSqlite.openDatabaseAsync(path, {
    useNewConnection: true,
  });

  try {
    const integrity = await connection.getFirstAsync(
      "PRAGMA integrity_check",
      [],
    );

    const keys = await connection.getAllAsync("PRAGMA foreign_key_check", []);

    const jobs = await connection.getFirstAsync(
      "SELECT count(*) AS count FROM shift_jobs",
      [],
    );

    const receipts = await connection.getFirstAsync(
      "SELECT count(*) AS count FROM shift_receipts",
      [],
    );

    return {
      integrity: integrity?.integrity_check,
      orphans: keys.length,
      jobs: jobs?.count,
      receipts: receipts?.count,
      journal,
    };
  } finally {
    await connection.closeAsync();
  }
};

const shiftOver = (path: string, journal: "wal" | "delete", now: number) =>
  new Shift({
    namespace: "process",
    queue: nodeSqliteQueue({
      sdk: journals[journal],
      database: { name: path },
    }),
    runtime: createMockRuntime({ now }),
    limits: { concurrency: 1, capacity: 100_000 },
    tasks: { work: task({ run: () => {} }) },
  });

for (const journal of JOURNALS) {
  test(`every acknowledged enqueue survives a SIGKILL at an arbitrary point (${journal})`, async () =>
    directory(async (root) => {
      const path = join(root, "queue.db");

      for (let round = 0; round < 3; round += 1) {
        const running = start("enqueue-loop", path, journal);

        await running.next("ready");

        const target =
          running.messages.filter((m) => m.type === "answer").length +
          20 +
          round * 17;

        while (
          running.messages.filter((m) => m.type === "answer").length < target
        ) {
          await running.next("answer");
        }

        await kill(running.process);

        const answers = running.messages.filter((m) => m.type === "answer");

        expect(answers.every((m) => m.status === "accepted")).toBe(true);

        const facts = await inspect(path, journal);

        expect(facts).toMatchObject({ integrity: "ok", orphans: 0 });
        expect(facts.jobs).toBe(facts.receipts);

        const jobs = shiftOver(path, journal, Date.now());

        try {
          for (const answer of answers) {
            const again = await jobs
              .task("work")
              .enqueue({ request: { id: `${answer.request}` } });

            expect(accepted(again).id).toBe(answer.job);
          }
        } finally {
          await jobs.dispose();
        }

        // Rounds reuse request ids r0..: a recovered id must never insert a second row.
        expect((await inspect(path, journal)).jobs).toBe(facts.jobs);
      }
    }));

  test(`a process killed after COMMIT but before its acknowledgement leaves one job its request id recovers (${journal})`, async () =>
    directory(async (root) => {
      const path = join(root, "queue.db");

      const running = start("commit-hang", path, journal, {
        hangCommit: 1,
        phase: "after",
      });

      await running.next("committed");
      await kill(running.process);
      expect(await inspect(path, journal)).toMatchObject({
        integrity: "ok",
        jobs: 1,
        receipts: 1,
      });

      const jobs = shiftOver(path, journal, Date.now());

      try {
        accepted(await jobs.task("work").enqueue({ request: { id: "hung" } }));
      } finally {
        await jobs.dispose();
      }

      expect((await inspect(path, journal)).jobs).toBe(1);
    }));

  test(`a process killed inside a submit before COMMIT leaves nothing and the request can be sent again (${journal})`, async () =>
    directory(async (root) => {
      const path = join(root, "queue.db");

      const running = start("commit-hang", path, journal, {
        hangCommit: 1,
        phase: "before",
      });

      await running.next("at-commit");
      await kill(running.process);

      const jobs = shiftOver(path, journal, Date.now());

      try {
        await jobs.ready();
        expect(await inspect(path, journal)).toMatchObject({
          integrity: "ok",
          jobs: 0,
          receipts: 0,
        });
        accepted(await jobs.task("work").enqueue({ request: { id: "hung" } }));
      } finally {
        await jobs.dispose();
      }

      expect((await inspect(path, journal)).jobs).toBe(1);
    }));

  test(`a process killed while its handler runs is recovered by another process once the lease expires (${journal})`, async () =>
    directory(async (root) => {
      const path = join(root, "queue.db");
      const running = start("run-hang", path, journal);
      const started = await running.next("started");

      await kill(running.process);

      const early = shiftOver(path, journal, Date.now());

      try {
        // The dead process still holds a live lease, so nothing may run yet.
        expect((await early.run()).started).toBe(0);
      } finally {
        await early.dispose();
      }

      let ran = 0;
      const runtime = createMockRuntime({ now: Date.now() + 120_000 });

      const late = new Shift({
        namespace: "process",
        queue: nodeSqliteQueue({
          sdk: journals[journal],
          database: { name: path },
        }),
        runtime,
        limits: { concurrency: 1, capacity: 100_000 },
        tasks: {
          work: task({
            run: () => {
              ran += 1;
            },
          }),
        },
      });

      try {
        // Recovery requeues the interrupted job one second out, so it runs on the next opportunity.
        expect((await late.run()).started).toBe(0);
        await runtime.advance(1000);

        const report = await late.run();

        expect(report).toMatchObject({ started: 1, succeeded: 1 });
        expect(ran).toBe(1);
        expect(await late.job(`${started.job}`).read()).toMatchObject({
          value: { state: "succeeded" },
        });
      } finally {
        await late.dispose();
      }
    }));
}

for (const journal of JOURNALS) {
  test(
    `four processes claiming from one file run every job once and never exceed the namespace limit (${journal})`,
    async () =>
      directory(async (root) => {
        const path = join(root, "queue.db");
        const total = 200;
        const limit = 2;

        await mkdir(join(root, "running"));

        const seed = new Shift({
          namespace: "process",
          queue: nodeSqliteQueue({
            sdk: journals[journal],
            database: { name: path },
          }),
          runtime: createMockRuntime({ now: Date.now() - 1000 }),
          limits: { concurrency: limit, capacity: 100_000 },
          tasks: { work: task({ run: () => {} }) },
        });

        try {
          for (let index = 0; index < total; index += 1) {
            accepted(await seed.task("work").enqueue());
          }
        } finally {
          await seed.dispose();
        }

        const workers = [0, 1, 2, 3].map(() =>
          start("worker", path, journal, {
            directory: root,
            concurrency: limit,
            busyTimeout: BUSY_TIMEOUT,
          }),
        );

        await Promise.all(workers.map((worker) => worker.next("ready")));

        for (const worker of workers) {
          worker.process.send("go");
        }

        try {
          const done = await Promise.all(
            workers.map((worker) => worker.next("done")),
          );

          const logs = (await readdir(root)).filter((name) =>
            name.startsWith("executions-"),
          );

          const lines = (
            await Promise.all(
              logs.map((name) => readFile(join(root, name), "utf8")),
            )
          )
            .join("")
            .trim()
            .split("\n");

          const ids = lines.map((line) => line.split(" ")[0]);

          const peak = Math.max(
            ...lines.map((line) =>
              Number.parseInt(line.split(" ")[1] ?? "0", 10),
            ),
          );

          expect(new Set(ids).size).toBe(total);
          expect(ids.length).toBe(total);
          expect(peak).toBeLessThanOrEqual(limit);
          expect(
            done.reduce(
              (sum, message) => sum + Number.parseInt(`${message.started}`, 10),
              0,
            ),
          ).toBe(total);
          expect(await inspect(path, journal)).toMatchObject({
            integrity: "ok",
            jobs: total,
          });
          // Contention between processes must be absorbed by the busy timeout. An opportunity may fail only after a wait of its whole length.
          expect(done.map((message) => message.failures)).toEqual([
            "",
            "",
            "",
            "",
          ]);
        } finally {
          await Promise.all(workers.map((worker) => kill(worker.process)));
        }
      }),
    120_000,
  );
}
