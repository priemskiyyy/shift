import type { Check } from "src/cases/Check";
import { record } from "src/journal/record";

/** Runs one case and writes its outcome to the journal. A case that throws is a failed case. */
export const judgeCase = async (name: string, run: () => Promise<Check[]>) => {
  record("case-started", { case: name });

  try {
    const checks = await run();
    const pass = checks.every((check) => check.pass);

    record("case-finished", { case: name, pass, checks });
  } catch (error) {
    record("case-finished", { case: name, pass: false, error: `${error}` });
  }
};
