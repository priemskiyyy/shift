import type { Check } from "src/cases/Check";
import { openCarried } from "src/shift/openCarried";
import { getFailure } from "src/utils/getFailure";

export const readCarried = async (): Promise<Check[]> => {
  const jobs = openCarried();
  const failure = await getFailure(jobs.ready());

  await jobs.dispose();

  return [
    {
      claim: "opens a queue that op-sqlite alone created",
      pass: failure === null,
      seen: failure ?? "opened",
    },
  ];
};
