import type { Check } from "src/cases/Check";
import { record } from "src/journal/record";
import type { Wake } from "src/shift/Wake";

const WAKES = 48;
const EVERY = 30;

/** Turns background delivery on and leaves work for a day: one plain and one network-gated job for every half hour. */
export const armWake = async (wake: Wake): Promise<Check[]> => {
  await wake.ready();
  await wake.background.enable();

  const status = wake.background.status.get();

  record("background-status", status);

  for (let index = 0; index < WAKES; index += 1) {
    const timing = { delay: { minutes: index * EVERY } };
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
