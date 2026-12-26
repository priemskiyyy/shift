/**
 * Host time and execution permission, injected into core.
 *
 * @example
 * ```ts
 * const runtime = reactNativeRuntime({ appState: AppState, randomUUID });
 * ```
 */
export type ShiftRuntime = {
  /** Whether the app is in the foreground. Anything but `active` ends foreground opportunities, and `unknown` fails closed. */
  appState: () => "active" | "inactive" | "background" | "unknown";
  /** Calls the listener when `appState()` may have changed and returns the function that stops it. */
  subscribeAppState: (listener: () => void) => () => void;
  /** Epoch milliseconds, for stored timestamps. It can jump when the device clock changes. */
  now: () => number;
  /** Milliseconds on a clock that never goes back, for budgets and deadlines. */
  monotonic: () => number;
  /** A fresh identifier of 1 to 1,024 characters. */
  randomUUID: () => string;
  /** A number from 0 up to but not including 1, for retry jitter. */
  random: () => number;
  /** A new `AbortController`. */
  createAbortController: () => AbortController;
  /** Calls `callback` once after `milliseconds`, unless `cancel()` runs first. */
  setTimer: (
    callback: () => void,
    milliseconds: number,
  ) => { cancel: () => void };
  /** Resolves on a later turn of the host's event loop, so other work can run. */
  yieldToHost: () => Promise<void>;
};
