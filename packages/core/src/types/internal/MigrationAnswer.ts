import type { StoredJob } from "src/types/StoredJob";

/** What one attempt to bring a job to the running version came to: `slow` ran out of time and stays as it was, and `waiting` cannot be tried now. */
export type MigrationAnswer =
  | { status: "ready"; job: StoredJob }
  | { status: "slow" }
  | { status: "waiting" };
