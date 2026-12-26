import type { ObservableValue } from "@priemskiyyy/shift";

import { useStore } from "src/hooks/internal/useStore";

/**
 * Reads any Shift observable: `jobs.background.status`, `jobs.status` or a
 * devtools inspector.
 * The observable's own subscribe is stable, so a render never resubscribes.
 *
 * @example
 * const background = useObservable(jobs.background.status);
 */
export const useObservable = <TValue>(
  observable: ObservableValue<TValue>,
): TValue => useStore(observable, observable.get);
