import type { QueueSession } from "src/utils/QueueSession";
import { claimRequest } from "src/testing/utils/claimRequest";

/** Claims a submitted job and returns its running record and lease. */
export const claimed = async (
  session: QueueSession,
  id: string,
  runner = "runner",
  at = 1000,
) => {
  const job = await session.readJob(id);

  if (job === null) {
    throw new Error("Missing fixture.");
  }

  const result = await session.claim(claimRequest(job, runner, at));

  if (result.status !== "applied" || result.job.lifecycle.state !== "running") {
    throw new Error("Claim failed.");
  }

  return { job: result.job, lease: result.job.lifecycle.lease };
};
