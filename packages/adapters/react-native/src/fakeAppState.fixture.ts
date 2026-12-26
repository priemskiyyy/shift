import type { AppStateLike } from "src/types/AppStateLike";

// Modeled on React Native 0.86.3: the state is a plain string, a listener hears
// changes only, addEventListener answers a subscription with remove(), and
// isAvailable is false where the native module is missing.
export const createFakeAppState = (initial: string | null = "active") => {
  const listeners = new Set<() => void>();

  const sdk: AppStateLike = {
    currentState: initial,
    isAvailable: true,
    addEventListener: (_event: "change", listener: () => void) => {
      listeners.add(listener);

      return {
        remove: () => {
          listeners.delete(listener);
        },
      };
    },
  };

  return {
    sdk,
    set: (state: string | null | undefined) => {
      sdk.currentState = state;

      for (const listener of [...listeners]) {
        listener();
      }
    },
    listenerCount: () => listeners.size,
  };
};
