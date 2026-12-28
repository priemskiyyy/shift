import type { Check } from "src/cases/Check";
import { readEvents } from "src/journal/readEvents";
import { openCrash } from "src/shift/openCrash";

export const readCrash = async (): Promise<Check[]> => {
  const jobs = openCrash();
  const page = await jobs.query({ limit: 1 }).read();
  const found = page.status === "ready" ? page.value.items[0] : undefined;

  if (found === undefined) {
    return [{ claim: "keeps the job", pass: false, seen: page.status }];
  }

  await jobs.start();

  const settled = await jobs.job(found.id).wait({ timeout: { seconds: 120 } });

  await jobs.dispose();

  const state = settled.status === "ready" ? settled.value.state : null;

  const interruptions =
    settled.status === "ready" ? settled.value.counts.interruption : null;

  const steps = readEvents().filter(
    ({ name, data }) => name === "step" && data.job === found.id,
  );

  const repeated =
    steps.length - new Set(steps.map(({ data }) => data.completed)).size;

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
    { claim: "no step ran twice", pass: repeated === 0, seen: repeated },
  ];
};
