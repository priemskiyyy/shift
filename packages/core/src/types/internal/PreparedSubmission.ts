import type { SubmitRequest } from "src/types/SubmitRequest";

/** A validated enqueue, ready to send once the queue is open and the time is read. */
export type PreparedSubmission = {
  command: Omit<SubmitRequest, "timing"> & {
    timing: Omit<SubmitRequest["timing"], "at">;
  };
  /** The deduplication scope of this task and owner. */
  scope: string;
  /** The request ID that recovers this submission when its answer is lost. */
  request: { id: string };
  /** The fingerprint a recovered receipt must match. */
  envelope: string;
};
