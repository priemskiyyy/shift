import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { clearTimeout, setTimeout } from "node:timers";
import { mutants } from "./mutants.mjs";
import { workspace } from "./packages.mjs";

// `pnpm test:mutation sqlite` plants only the mistakes that say so, or that are in a file with that name.
const [, , wanted = ""] = process.argv;

/** Milliseconds a test file may take before any mistake is planted, also on a slow machine. */
const BASELINE_PATIENCE = 300_000;

/** The shortest time, in milliseconds, after which a run with a mistake counts as hanging. */
const SHORTEST_PATIENCE = 90_000;

for (const { file, find, describes } of mutants) {
  const places =
    readFileSync(path.join(workspace, file), "utf8").split(find).length - 1;

  if (places !== 1) {
    console.error(
      `"${describes}" fits ${places} places in ${file}. It has to fit one:\n${find}`,
    );
    process.exit(1);
  }
}

// Vitest writes its report into one file for all runs unless it is told otherwise.
const reports = mkdtempSync(path.join(tmpdir(), "shift-mutants-"));
const running = new Set();

// Each run is a process group of its own, so one that hangs would outlive this script.
process.on("exit", () => {
  for (const pid of running) {
    process.kill(-pid, "SIGKILL");
  }

  rmSync(reports, { recursive: true, force: true });
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => process.exit(1));
}

// Vitest says it so for a test and for a hook.
const OUT_OF_TIME = /(?:Test|Hook) timed out in \d+ms/;

const readFailures = (report) => {
  try {
    return JSON.parse(readFileSync(report, "utf8")).testResults.flatMap(
      ({ assertionResults }) =>
        assertionResults.flatMap(({ status, fullName, failureMessages }) => {
          if (status !== "failed") {
            return [];
          }

          return [
            {
              says: `${fullName} (${(failureMessages[0] ?? "").split("\n")[0]})`,
              isOutOfTime: failureMessages.every((message) =>
                OUT_OF_TIME.test(message),
              ),
            },
          ];
        }),
    );
  } catch {
    return null;
  }
};

let runs = 0;

const run = (tests, mutant, patience) =>
  new Promise((resolve) => {
    runs += 1;

    const report = path.join(reports, `${runs}.json`);

    const child = spawn(
      "node_modules/.bin/vitest",
      [
        "run",
        "--config",
        "scripts/mutate.config.mjs",
        "--reporter",
        "json",
        "--outputFile",
        report,
        // One red test has noticed it.
        "--bail",
        "1",
        "--testTimeout",
        "30000",
        "--maxWorkers",
        "1",
        ...tests,
      ],
      {
        cwd: workspace,
        env: { ...process.env, SHIFT_MUTANT: mutant },
        stdio: "ignore",
        detached: true,
      },
    );

    running.add(child.pid);

    const started = performance.now();
    let hangs = false;

    const timer = setTimeout(() => {
      hangs = true;
      process.kill(-child.pid, "SIGKILL");
    }, patience);

    child.on("close", (code) => {
      clearTimeout(timer);
      running.delete(child.pid);
      resolve({
        code,
        hangs,
        took: performance.now() - started,
        failed: readFailures(report),
      });
    });
  });

// All at once they starve each other, and a test with a short limit turns red without any mistake.
const runAll = async (items, task) => {
  const queue = [...items];

  const drain = async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      await task(item);
    }
  };

  await Promise.all(Array.from({ length: availableParallelism() }, drain));
};

const chosen = [...mutants.entries()].filter(([, { file, describes }]) =>
  `${file}: ${describes}`.includes(wanted),
);

const files = [...new Set(chosen.flatMap(([, { tests }]) => tests))];
const patiences = new Map();
const problems = [];

await runAll(files, async (file) => {
  const { code, hangs, took, failed } = await run(
    [file],
    undefined,
    BASELINE_PATIENCE,
  );

  if (hangs || code !== 0 || failed === null || failed.length > 0) {
    problems.push(
      `${file}: ${failed?.map(({ says }) => says).join(", ") || "no report"}`,
    );
  }

  patiences.set(file, Math.max(SHORTEST_PATIENCE, took * 5));
});

if (problems.length > 0) {
  console.error(
    `Before any mistake is planted:\n  ${problems.join("\n  ")}\nA mutation run against them proves nothing.`,
  );
  process.exit(1);
}

console.log(`Baseline green. Planting ${chosen.length} mistakes.\n`);

// "SLOW" says nothing yet: the mistake may have made a test wait for ever, or the machine was busy.
const plant = async ([number, { tests }]) => {
  const { hangs, failed } = await run(
    tests,
    `${number}`,
    tests.reduce((sum, file) => sum + patiences.get(file), 0),
  );

  if (hangs) {
    return "SLOW";
  }

  // A run also fails when the mistake does not compile, and then no test has noticed it.
  if (failed === null || failed.length === 0) {
    return "SURVIVED";
  }

  if (failed.every(({ isOutOfTime }) => isOutOfTime)) {
    return "SLOW";
  }

  return "CAUGHT";
};

const survivors = [];
const endless = [];
const slow = [];

await runAll(chosen, async (mutant) => {
  const [, { describes }] = mutant;
  const answer = await plant(mutant);

  if (answer === "SLOW") {
    slow.push(mutant);

    return;
  }

  if (answer === "SURVIVED") {
    survivors.push(describes);
  }

  console.log(`${answer.padEnd(8)} ${describes}`);
});

// Alone on the machine, what is still too slow does not end because of the mistake. No assertion has seen it, so it is listed by itself.
for (const mutant of slow) {
  const [, { describes }] = mutant;
  const answer = await plant(mutant);

  if (answer === "SURVIVED") {
    survivors.push(describes);
  }

  if (answer === "SLOW") {
    endless.push(describes);
  }

  console.log(
    `${(answer === "SLOW" ? "ENDLESS" : answer).padEnd(8)} ${describes}`,
  );
}

console.log(
  `\n${chosen.length - survivors.length - endless.length} of ${chosen.length} mistakes noticed by an assertion.`,
);

if (endless.length > 0) {
  console.error(
    `\nOnly a test that never ends has noticed these, and no assertion. Each needs a test that fails:\n  ${endless.join("\n  ")}`,
  );
  process.exitCode = 1;
}

if (survivors.length > 0) {
  console.error(
    `\nNot noticed, each a missing test or dead code:\n  ${survivors.join("\n  ")}`,
  );
  process.exit(1);
}
