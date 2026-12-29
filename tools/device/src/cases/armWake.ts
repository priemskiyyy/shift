import type { Duration } from "@priemskiyyy/shift";
import type { Check } from "src/cases/Check";
import { record } from "src/journal/record";
import type { Wake } from "src/shift/Wake";

const WAKES = 48;
const EVERY = 30;

export const armWake = async (wake: Wake): Promise<Check[]> => {
  await wake.ready();
  await wake.background.enable();

  const status = wake.background.status.get();

  record("background-status", status);

  for (let index = 0; index < WAKES; index += 1) {
    const timing = { delay: `${index * EVERY}m` } satisfies { delay: Duration };
    const label = `${index}`;

    await wake.task("note").enqueue({ label }, { timing });
    await wake.task("gated").enqueue({ label }, { timing });
  }

  const registered =
    status.status === "ready" && status.observed !== null
      ? status.observed.registered
      : false;

  return [
    {
      claim: "the system holds the registration",
      pass: registered === true,
      seen: registered,
    },
  ];
};
