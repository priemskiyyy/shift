import type { JobView } from "@priemskiyyy/shift";
import type { StoredError } from "@priemskiyyy/shift/adapter";

/** One job without its payload, output or effect key, with the code and category of a failure. */
export type DevtoolsJob = Pick<
  JobView,
  "id" | "task" | "state" | "payload" | "counts" | "timestamps"
> & {
  effect: { outcome: JobView["effect"]["outcome"] };
  error: Pick<StoredError, "code" | "category"> | null;
};
