/**
 * A value to read and to watch: `get()` returns a stable snapshot, and
 * `subscribe()` calls the listener after each change and returns the function
 * that stops it. Neither runs a job.
 *
 * @example
 * ```ts
 * const unsubscribe = jobs.status.subscribe(() => render(jobs.status.get()));
 * ```
 */
export type ObservableValue<TValue> = {
  get: () => TValue;
  subscribe: (listener: () => void) => () => void;
};
