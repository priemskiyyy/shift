import type { StoredJob } from "src/types/StoredJob";

export type RunningJob = StoredJob & {
  lifecycle: Extract<StoredJob["lifecycle"], { state: "running" }>;
  payload: Extract<StoredJob["payload"], { status: "retained" }>;
};
