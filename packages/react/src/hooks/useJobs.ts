import type {
  JobPage,
  ObservableValue,
  Observed,
  QueryHandle,
  TaskDefinition,
} from "@priemskiyyy/shift";

import { useStore } from "src/hooks/internal/useStore";

const NO_QUERY: ObservableValue<null> = Object.freeze({
  get: () => null,
  subscribe: () => () => {},
});

const NOT_READ: { status: "uninitialized" } = Object.freeze({
  status: "uninitialized",
});

// A server render and the hydrating pass read the same snapshot, whatever this process has loaded.
const getUnreadSnapshot = () => NOT_READ;
const getNoSnapshot = () => null;

/**
 * Observes one bounded query page, or answers `null` for no query. Observing
 * never starts execution.
 *
 * @example
 * ```tsx
 * const page = useJobs(jobs.query({ limit: 20 }));
 * ```
 */
export const useJobs = <TDefinition extends TaskDefinition>(
  handle: QueryHandle<TDefinition> | null,
): Observed<JobPage<TDefinition>> | null => {
  const observable: ObservableValue<Observed<JobPage<TDefinition>> | null> =
    handle ?? NO_QUERY;

  return useStore(
    observable,
    handle === null ? getNoSnapshot : getUnreadSnapshot,
  );
};
