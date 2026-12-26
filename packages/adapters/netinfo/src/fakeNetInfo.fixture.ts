import type { NetInfoLike } from "src/types/NetInfoLike";
import type { NetInfoStateLike } from "src/types/NetInfoStateLike";

export const WIFI_STATE: NetInfoStateLike = {
  type: "wifi",
  isConnected: true,
  isInternetReachable: true,
  details: { isConnectionExpensive: false },
};

export const CELLULAR_STATE: NetInfoStateLike = {
  type: "cellular",
  isConnected: true,
  isInternetReachable: true,
  details: { isConnectionExpensive: true },
};

// What both platforms answer without a connection.
export const NONE_STATE: NetInfoStateLike = {
  type: "none",
  isConnected: false,
  isInternetReachable: false,
  details: null,
};

// Modeled on NetInfo 12.0.1: a new listener hears the latest known state at
// once, inside addEventListener, and fetch answers that state.
export const createFakeNetInfo = (initial: NetInfoStateLike = WIFI_STATE) => {
  const listeners = new Set<(state: NetInfoStateLike) => void>();
  const calls = { fetch: 0, configure: 0, refresh: 0 };

  let current = initial;

  const sdk = {
    fetch: () => {
      calls.fetch += 1;

      return Promise.resolve(current);
    },
    addEventListener: (listener: (state: NetInfoStateLike) => void) => {
      listeners.add(listener);
      listener(current);

      return () => {
        listeners.delete(listener);
      };
    },
    // Present, as on the real module, so a test can prove they are never called.
    configure: () => {
      calls.configure += 1;
    },
    refresh: () => {
      calls.refresh += 1;

      return Promise.resolve(current);
    },
  } satisfies NetInfoLike & {
    configure: () => void;
    refresh: () => Promise<NetInfoStateLike>;
  };

  return {
    sdk,
    calls,
    emit: (state: NetInfoStateLike) => {
      current = state;

      for (const listener of [...listeners]) {
        listener(state);
      }
    },
    listenerCount: () => listeners.size,
  };
};
