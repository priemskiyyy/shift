import type { Store } from "../types/Store";

export const createStore = <TValue>(initial: TValue): Store<TValue> => {
  let value = initial;

  const listeners = new Set<() => void>();

  return {
    get: () => value,
    set: (next) => {
      value = next;

      for (const listener of [...listeners]) {
        listener();
      }
    },
    subscribe: (listener) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
  };
};
