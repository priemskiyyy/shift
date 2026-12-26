import type { NetworkEntry } from "../types/FieldApi";
import type { Tone } from "../utils/Tone";

/** What the server did with a request, in the words the network log uses. `{subject}` is what was sent. */
export const NETWORK_OUTCOME_WORDS: Record<
  NetworkEntry["outcome"],
  { tone: Tone; badge: string; sentence: string }
> = {
  applied: {
    tone: "positive",
    badge: "Applied",
    sentence: "{subject} sent: applied",
  },
  duplicate: {
    tone: "neutral",
    badge: "Ignored",
    sentence: "{subject} sent again: ignored as a duplicate",
  },
  "answer-lost": {
    tone: "warning",
    badge: "Answer lost",
    sentence: "{subject}: the server applied it, the answer was lost",
  },
  unavailable: {
    tone: "warning",
    badge: "503",
    sentence: "{subject}: server busy (503)",
  },
  rejected: {
    tone: "danger",
    badge: "422",
    sentence: "{subject}: rejected (422)",
  },
};
