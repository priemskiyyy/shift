import type { JobView } from "@priemskiyyy/shift";

/** What a job's effect says, as a short badge and as the answer to "was it confirmed?". */
export const EFFECT_WORDS: Record<
  JobView["effect"]["outcome"],
  { badge: string; answer: string }
> = {
  "not-started": { badge: "Not sent", answer: "No: nothing was sent yet." },
  unknown: {
    badge: "Not confirmed",
    answer: "Not yet: no success answer has come back.",
  },
  "reported-complete": {
    badge: "Confirmed",
    answer: "Yes: the server confirmed it.",
  },
};
