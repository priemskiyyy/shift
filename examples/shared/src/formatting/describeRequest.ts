import { NETWORK_OUTCOME_WORDS } from "../constants/NETWORK_OUTCOME_WORDS";
import type { NetworkEntry } from "../types/FieldApi";

/** Says what the server did with one request. */
export const describeRequest = (
  entry: Pick<NetworkEntry, "subject" | "outcome">,
) =>
  NETWORK_OUTCOME_WORDS[entry.outcome].sentence.replace(
    "{subject}",
    entry.subject,
  );
