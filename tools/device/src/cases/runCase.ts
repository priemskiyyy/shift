import { armExpiration } from "src/cases/armExpiration";
import { armWake } from "src/cases/armWake";
import type { Check } from "src/cases/Check";
import { checkExpoEngine } from "src/cases/checkExpoEngine";
import { checkOpEngine } from "src/cases/checkOpEngine";
import { checkOwners } from "src/cases/checkOwners";
import { finishExpiration } from "src/cases/finishExpiration";
import { readCarried } from "src/cases/readCarried";
import { readCrash } from "src/cases/readCrash";
import { readRestore } from "src/cases/readRestore";
import { readWake } from "src/cases/readWake";
import { writeCrash } from "src/cases/writeCrash";
import { writeRestore } from "src/cases/writeRestore";
import { record } from "src/journal/record";
import type { Wake } from "src/shift/Wake";

const CASES: Record<string, (wake: Wake) => Promise<Check[]>> = {
  "expo-engine": checkExpoEngine,
  "op-engine": checkOpEngine,
  owners: checkOwners,
  "restore-write": writeRestore,
  "restore-read": readRestore,
  "crash-write": writeCrash,
  "crash-read": readCrash,
  "carried-read": readCarried,
  "wake-arm": armWake,
  "wake-read": readWake,
  "expiration-arm": armExpiration,
  "expiration-finish": finishExpiration,
};

/** Runs one named case and writes its outcome to the journal. A case that throws is a failed case. */
export const runCase = async (name: string, wake: Wake) => {
  const run = CASES[name];

  if (run === undefined) {
    record("case-unknown", { case: name });

    return;
  }

  record("case-started", { case: name });

  try {
    const checks = await run(wake);
    const pass = checks.every((check) => check.pass);

    record("case-finished", { case: name, pass, checks });
  } catch (error) {
    record("case-finished", { case: name, pass: false, error: `${error}` });
  }
};
