import type { JobView } from "@priemskiyyy/shift";
import { RETRY } from "../constants/RETRY";

/** A failed job that used fewer attempts than its retry budget was stopped early, and only a rejection does that. */
export const wasRejected = (counts: Pick<JobView["counts"], "failure">) =>
  counts.failure <= RETRY.maxRetries;
