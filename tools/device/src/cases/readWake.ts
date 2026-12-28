import type { Check } from "src/cases/Check";
import { record } from "src/journal/record";
import type { Wake } from "src/shift/Wake";
import { evidenceTrigger } from "src/trigger/evidenceTrigger";

/** Writes down what the wake queue looks like, and runs nothing. */
export const readWake = async (wake: Wake): Promise<Check[]> => {
  await wake.background.inspect();
  record("background-status", wake.background.status.get());

  record("pending-requests", {
    requests: (await evidenceTrigger?.pendingRequests()) ?? null,
  });

  const page = await wake.query({ limit: 200, order: "oldest" }).read();

  if (page.status !== "ready") {
    return [{ claim: "reads the queue", pass: false, seen: page.status }];
  }

  const { items: jobs } = page.value;

  record("wake-jobs", {
    jobs: jobs.map(({ id, task, state, counts }) => ({
      id,
      task: task.id,
      state,
      counts,
    })),
  });

  return [{ claim: "reads the queue", pass: true, seen: jobs.length }];
};
