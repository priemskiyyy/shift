import type { CreateMockRuntimeOptions } from "src/mock/types/CreateMockRuntimeOptions";
import type { MockRuntime } from "src/mock/types/MockRuntime";
import type { ShiftRuntime } from "src/types/ShiftRuntime";
import { ValueStore } from "src/utils/common/ValueStore";

let instances = 0;

/**
 * A manually advanced host clock and application lifecycle for deterministic
 * tests.
 *
 * @example
 * ```ts
 * const runtime = createMockRuntime();
 * await runtime.advance(1000);
 * ```
 */
export const createMockRuntime = (
  options: CreateMockRuntimeOptions = {},
): MockRuntime => {
  instances += 1;

  const instance = instances;
  const state = new ValueStore<ReturnType<ShiftRuntime["appState"]>>("active");
  const timers = new Set<{ at: number; callback: () => void }>();
  let wall = options.now ?? 1_000_000;
  let monotonic = 0;
  let identity = 0;

  const flush = async () => {
    for (let turn = 0; turn < 100; turn += 1) {
      await Promise.resolve();
    }
  };

  const advance = async (milliseconds: number) => {
    const target = monotonic + milliseconds;

    await flush();

    while (true) {
      const next = [...timers].sort((left, right) => left.at - right.at)[0];

      if (next === undefined || next.at > target) {
        break;
      }

      wall += next.at - monotonic;
      monotonic = next.at;
      timers.delete(next);
      next.callback();
      await flush();
    }

    wall += target - monotonic;
    monotonic = target;
    await flush();
  };

  return {
    appState: state.get,
    subscribeAppState: state.subscribe,
    setAppState: state.set,
    now: () => wall,
    monotonic: () => monotonic,
    randomUUID: () => {
      identity += 1;

      return `mock-${instance}-${identity}`;
    },
    random: () => 0.5,
    createAbortController: () => new AbortController(),
    yieldToHost: () => Promise.resolve(),
    setTimer: (callback, milliseconds) => {
      const timer = { at: monotonic + milliseconds, callback };

      timers.add(timer);

      return {
        cancel: () => {
          timers.delete(timer);
        },
      };
    },
    pendingTimers: () => timers.size,
    flush,
    advance,
  };
};
