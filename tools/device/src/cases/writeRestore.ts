import type { Check } from "src/cases/Check";
import { openRestored } from "src/shift/openRestored";

/** The first installation: it binds the queue to itself and leaves one job behind. */
export const writeRestore = async (): Promise<Check[]> => {
  const jobs = openRestored("installation-a");

  const answer = await jobs
    .task("note")
    .enqueue({ label: "restored" }, { request: { id: "restored" } });

  await jobs.dispose();

  return [
    {
      claim: "stores a job for installation A",
      pass: answer.status === "accepted",
      seen: answer.status,
    },
  ];
};
