import type { ObservableValue } from "@priemskiyyy/shift";
import { useSyncExternalStore } from "react";

/**
 * Reads an observable with an explicit server snapshot. A server render and
 * the hydrating pass read `server`, so the HTML never holds what one process
 * happened to load.
 */
export const useStore = <TValue>(
  observable: ObservableValue<TValue>,
  server: () => TValue,
): TValue => useSyncExternalStore(observable.subscribe, observable.get, server);
