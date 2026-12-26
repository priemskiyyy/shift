import type {
  JobHandle,
  JobView,
  ObservableValue,
  Observed,
  TaskDefinition,
} from "@priemskiyyy/shift";

import { useStore } from "src/hooks/internal/useStore";

const NO_JOB: ObservableValue<null> = Object.freeze({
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
 * Observes one job's snapshot, or answers `null` for no job. Observing starts,
 * holds and cancels nothing: the job runs whether or not a component watches
 * it.
 *
 * @example
 * ```tsx
 * const job = useJob(jobs.task("send").job(id));
 *
 * if (job?.status === "ready" && job.value.state === "running") {
 *   return <Spinner />;
 * }
 * ```
 */
export const useJob = <TDefinition extends TaskDefinition>(
  handle: JobHandle<TDefinition> | null,
): Observed<JobView<TDefinition>> | null => {
  const observable: ObservableValue<Observed<JobView<TDefinition>> | null> =
    handle ?? NO_JOB;

  return useStore(
    observable,
    handle === null ? getNoSnapshot : getUnreadSnapshot,
  );
};
