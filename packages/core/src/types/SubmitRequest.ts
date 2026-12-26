import type { JobPolicy } from "src/types/JobPolicy";
import type { OwnerDescriptor } from "src/types/OwnerDescriptor";
import type { RawEnvelope } from "src/types/RawEnvelope";
import type { StoredJob } from "src/types/StoredJob";

/**
 * Everything the queue needs to accept one job in a single atomic step.
 */
export type SubmitRequest = {
  job: { id: string };
  task: { id: string; version: number };
  submission: { scope: string; request: { id: string }; fingerprint: string };
  input: RawEnvelope;
  policy: JobPolicy;
  owner: OwnerDescriptor | null;
  effect: { key: string };
  timing: {
    at: number;
    delay: number;
    notBefore: number | null;
    expires: number | null;
  };
  dedupe: StoredJob["dedupe"];
};
