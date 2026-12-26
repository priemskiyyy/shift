import type { JobView } from "@priemskiyyy/shift";
import { wasRejected } from "../utils/wasRejected";

/** Why a job ended as failed: a rejection is final at once, and anything else ran out of retries. */
export const describeFailure = (counts: Pick<JobView["counts"], "failure">) => {
  if (wasRejected(counts)) {
    return "the server rejected it";
  }

  return "retries ran out";
};
