import type { Check } from "src/cases/Check";
import { record } from "src/journal/record";
import { openCarried } from "src/shift/openCarried";

/** Leaves one job in a queue file made by op-sqlite alone. */
export const writeCarried = async (): Promise<Check[]> => {
  const jobs = openCarried();
  const answer = await jobs.task("note").enqueue({ label: "carried" });

  record("storage-facts", { kind: "carried", facts: jobs.storage.facts });
  await jobs.dispose();

  return [
    {
      claim: "stores a job with op-sqlite alone",
      pass: answer.status === "accepted",
      seen: answer.status,
    },
  ];
};
