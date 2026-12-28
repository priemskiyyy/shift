import type { Check } from "src/cases/Check";
import type { Wake } from "src/shift/Wake";

/** Leaves two long jobs for the next wake: one that checks its lease and one that ignores everything. */
export const armExpiration = async (wake: Wake): Promise<Check[]> => {
  await wake.ready();
  await wake.background.enable();

  const priority = 5;
  const steps = await wake.task("steps").enqueue({ count: 40 }, { priority });

  const stubborn = await wake
    .task("stubborn")
    .enqueue({ seconds: 45 }, { priority });

  return [
    {
      claim: "stores both jobs",
      pass: steps.status === "accepted" && stubborn.status === "accepted",
      seen: `${steps.status}, ${stubborn.status}`,
    },
  ];
};
