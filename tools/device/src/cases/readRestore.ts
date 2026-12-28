import type { Check } from "src/cases/Check";
import { openRestored } from "src/shift/openRestored";
import { getFailure } from "src/utils/getFailure";
import { pause } from "src/utils/pause";

const PATIENCE = 5000;

const readBlocked = async (identity: string | null) => {
  const jobs = openRestored(identity);

  await jobs.start();
  await pause(PATIENCE);

  const page = await jobs.query({}).read();
  const job = page.status === "ready" ? page.value.items[0] : undefined;

  const explanation =
    job === undefined ? null : await jobs.job(job.id).explain();

  const wrong = await getFailure(
    jobs.installation.verify({ identity: "installation-b" }),
  );

  await jobs.dispose();

  return {
    state: job?.state ?? null,
    blocked:
      explanation?.status === "ready" &&
      explanation.blockers.some(({ kind }) => kind === "installation"),
    wrong,
  };
};

/** The second installation: the database came from another one, and nothing may run until that is settled. */
export const readRestore = async (): Promise<Check[]> => {
  const other = await readBlocked("installation-b");
  const unproved = await readBlocked(null);
  const jobs = openRestored(null);

  await jobs.start();
  await jobs.installation.verify({ identity: "installation-a" });

  const page = await jobs.query({}).read();
  const id = page.status === "ready" ? page.value.items[0]?.id : undefined;

  const settled =
    id === undefined
      ? null
      : await jobs.job(id).wait({ timeout: { seconds: 20 } });

  await jobs.dispose();

  const state = settled?.status === "ready" ? settled.value.state : null;

  return [
    {
      claim: "another installation leaves the job queued",
      pass: other.state === "queued",
      seen: other.state,
    },
    {
      claim: "it names the installation as the blocker",
      pass: other.blocked,
      seen: other.blocked,
    },
    {
      claim: "it cannot bind the queue to itself",
      pass: other.wrong === "INVALID_CONFIGURATION",
      seen: other.wrong,
    },
    {
      claim: "an unproved installation leaves the job queued",
      pass: unproved.state === "queued" && unproved.blocked,
      seen: unproved.state,
    },
    {
      claim: "the job runs once the right installation is verified",
      pass: state === "succeeded",
      seen: state,
    },
  ];
};
