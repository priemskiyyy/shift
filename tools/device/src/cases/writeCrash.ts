import type { Check } from "src/cases/Check";
import { openCrash } from "src/shift/openCrash";

/** Starts a job of 20 steps and leaves it running, to be killed from outside. */
export const writeCrash = async (): Promise<Check[]> => {
  const jobs = openCrash();
  const answer = await jobs.task("steps").enqueue({ count: 20 });

  await jobs.start();

  return [
    {
      claim: "starts the job",
      pass: answer.status === "accepted",
      seen: answer.status === "accepted" ? answer.job.id : answer.status,
    },
  ];
};
