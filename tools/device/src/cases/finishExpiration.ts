import type { Check } from "src/cases/Check";
import { readWake } from "src/cases/readWake";
import type { Wake } from "src/shift/Wake";

const LONG_TASKS = ["steps", "stubborn"];

/** Runs the wake queue in the foreground until the two long jobs that a wake was cut off in are done. */
export const finishExpiration = async (wake: Wake): Promise<Check[]> => {
  await readWake(wake);
  await wake.start();

  const page = await wake.query({ limit: 200, order: "newest" }).read();
  const jobs = page.status === "ready" ? page.value.items : [];
  const long = jobs.filter(({ task }) => LONG_TASKS.includes(task.id));

  const states = await Promise.all(
    long.map(async ({ id, task }) => {
      const settled = await wake.job(id).wait({ timeout: { seconds: 180 } });
      const state = settled.status === "ready" ? settled.value.state : null;

      return { claim: `finishes ${task.id}`, state };
    }),
  );

  await wake.stop();
  await readWake(wake);

  return states.map(({ claim, state }) => ({
    claim,
    pass: state === "succeeded",
    seen: state,
  }));
};
