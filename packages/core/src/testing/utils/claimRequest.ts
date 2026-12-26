import type { StoredJob } from "src/types/StoredJob";

export const claimRequest = (job: StoredJob, runner: string, at = 1000) => ({
  job: { id: job.id, revision: job.revision },
  task: job.task,
  runner: { id: runner },
  execution: { id: `${runner}:execution` },
  at,
  duration: 60_000,
});
