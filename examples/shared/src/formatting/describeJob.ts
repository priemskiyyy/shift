import type { JobView } from "@priemskiyyy/shift";
import { match } from "ts-pattern";
import { describeFailure } from "./describeFailure";
import { wasRejected } from "../utils/wasRejected";
import { formatProgress } from "./formatProgress";

type DescribedJob = Pick<JobView, "state" | "counts" | "progress"> & {
  /** Present on a cancelled job: who or what cancelled it. */
  reason?: string;
};

/** One plain sentence about what a job is doing and why. */
export const describeJob = (job: DescribedJob) =>
  match(job)
    .with({ state: "queued" }, ({ counts }) => {
      if (counts.interruption > 0) {
        return "Interrupted. Resuming from its last saved progress.";
      }

      if (counts.failure > 0) {
        return "Retrying soon.";
      }

      return "Saved on this device. Waiting for its turn.";
    })
    .with({ state: "blocked" }, () => "Put off until a later time.")
    .with({ state: "running" }, ({ progress }) => {
      const text = formatProgress(progress);

      if (text === null) {
        return "Running.";
      }

      return `Running: ${text} sent.`;
    })
    .with({ state: "succeeded" }, () => "Done. The server confirmed it.")
    .with({ state: "failed" }, ({ counts }) => {
      if (wasRejected(counts)) {
        return `Stopped: ${describeFailure(counts)} (422). Shift never retries a rejection.`;
      }

      return `Stopped: ${describeFailure(counts)}.`;
    })
    .with({ state: "cancelled" }, ({ reason }) => {
      if (reason === "owner-revoked") {
        return "Cancelled: the crew session ended.";
      }

      return "Cancelled.";
    })
    .with({ state: "expired" }, () => "Expired before it could start.")
    .with(
      { state: "quarantined" },
      () => "Held back for review. It will not run again alone.",
    )
    .exhaustive();
