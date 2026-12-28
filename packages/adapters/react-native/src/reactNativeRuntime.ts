import type { ShiftRuntime } from "@priemskiyyy/shift";

import type { ReactNativeRuntimeOptions } from "src/types/ReactNativeRuntimeOptions";
import { readAppState } from "src/utils/readAppState";

/**
 * A runtime made of explicit host capabilities: `AppState`, the platform clock
 * and timers, and an application-owned UUID source. Creating it touches
 * nothing.
 *
 * @example
 * ```ts
 * const runtime = reactNativeRuntime({ appState: AppState, randomUUID: Crypto.randomUUID });
 * ```
 */
export const reactNativeRuntime = ({
  appState,
  randomUUID,
}: ReactNativeRuntimeOptions): ShiftRuntime => ({
  appState: () => readAppState(appState),
  subscribeAppState: (listener) => {
    if (!appState.isAvailable) {
      return () => {};
    }

    const subscription = appState.addEventListener("change", listener);

    return () => subscription?.remove();
  },
  now: () => Date.now(),
  monotonic: () => performance.now(),
  randomUUID,
  random: () => Math.random(),
  createAbortController: () => new AbortController(),
  setTimer: (callback, milliseconds) => {
    const timer = setTimeout(callback, milliseconds);

    return { cancel: () => clearTimeout(timer) };
  },
  yieldToHost: () =>
    new Promise((resolve) => {
      setTimeout(resolve, 0);

      // React Native fires timers from the frames of the screen, and Samsung's Android stops those a few seconds after the app is hidden. An idle callback needs no frame. Safari has none.
      if ("requestIdleCallback" in globalThis) {
        requestIdleCallback(() => resolve());
      }
    }),
});
