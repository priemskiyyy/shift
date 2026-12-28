import type { Check } from "src/cases/Check";
import { openCrash } from "src/shift/openCrash";

/** After the kill: the job must still read as running, then be recovered and finished from its checkpoint. */
export const readCrash = async (): Promise<Check[]> => {
  const jobs = openCrash();
  const page = await jobs.query({ limit: 1 }).read();
  const found = page.status === "ready" ? page.value.items[0] : undefined;

  if (found === undefined) {
    return [{ claim: "keeps the job", pass: false, seen: page.status }];
  }

  const began = performance.now();

  await jobs.start();

  const settled = await jobs.job(found.id).wait({ timeout: { seconds: 120 } });

  const waited = Math.round((performance.now() - began) / 1000);

  await jobs.dispose();

  const state = settled.status === "ready" ? settled.value.state : null;

  const interruptions =
    settled.status === "ready" ? settled.value.counts.interruption : null;

  return [
    {
      claim: "the killed job is still running in storage",
      pass: found.state === "running",
      seen: found.state,
    },
    { claim: "it is finished later", pass: state === "succeeded", seen: state },
    {
      claim: "the kill counts as one interruption",
      pass: interruptions === 1,
      seen: interruptions,
    },
    { claim: "seconds until it finished", pass: true, seen: waited },
  ];
};
