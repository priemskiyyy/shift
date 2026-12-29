import type { ReachStateLike } from "src/types/ReachStateLike";
import { assertUnreachable } from "src/utils/common/assertUnreachable";

/** Whether the evidence says exactly what a task needs. What is unknown never does. */
export const isNetworkMet = (
  required: "online" | "unmetered",
  { connection, internet, cost, evidence }: ReachStateLike,
) => {
  if (connection.status !== "connected") {
    return false;
  }

  // A source that does not look at the internet leaves the link, which is all that a cold wake on iOS has.
  if (
    evidence["internet.status"].status !== "unsupported" &&
    internet.status !== "online"
  ) {
    return false;
  }

  if (required === "online") {
    return true;
  }

  if (required === "unmetered") {
    return cost.metered === false;
  }

  return assertUnreachable(required);
};
