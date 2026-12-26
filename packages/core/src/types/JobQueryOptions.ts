import type { JobQueryInput } from "src/types/internal/JobQueryInput";
import type { TaskOwner } from "src/types/TaskOwner";

/**
 * Filters and paging for a bounded page of jobs. An owner is the same `{ key,
 * generation }` a handle or a handler reads, and an owner handle is accepted as
 * is.
 *
 * @example
 * ```ts
 * jobs.query({ states: ["failed"], owner, limit: 20 });
 * ```
 */
export type JobQueryOptions = Omit<
  JobQueryInput,
  "payload" | "settled" | "owner"
> & { owner?: TaskOwner };
