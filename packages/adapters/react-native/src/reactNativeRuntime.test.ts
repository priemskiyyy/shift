import { Shift, task } from "@priemskiyyy/shift";
import { createMockQueue, createMockScheduler } from "@priemskiyyy/shift/mock";
import { expect, test, vi } from "vitest";

import { createFakeAppState } from "src/fakeAppState.fixture";
import { reactNativeRuntime } from "src/reactNativeRuntime";
import type { AppStateStatus } from "src/types/internal/AppStateStatus";

const create = (appState = createFakeAppState()) =>
  reactNativeRuntime({ appState: appState.sdk, randomUUID: () => "id" });

test("creating the runtime reads and subscribes to nothing", () => {
  const appState = createFakeAppState();
  const state = vi.spyOn(appState.sdk, "currentState", "get");
  const available = vi.spyOn(appState.sdk, "isAvailable", "get");

  create(appState);
  expect(state).not.toHaveBeenCalled();
  expect(available).not.toHaveBeenCalled();
  expect(appState.listenerCount()).toBe(0);
});

test("every status React Native reports maps to the state Shift acts on", () => {
  const expected: Record<AppStateStatus, string> = {
    active: "active",
    inactive: "inactive",
    background: "background",
    unknown: "unknown",
    extension: "unknown",
  };

  const appState = createFakeAppState();
  const runtime = create(appState);

  for (const [status, state] of Object.entries(expected)) {
    appState.set(status);
    expect(runtime.appState(), status).toBe(state);
  }
});

test("a missing state, a status a later release adds and an inherited key are unknown", () => {
  const appState = createFakeAppState();
  const runtime = create(appState);

  for (const state of [
    null,
    undefined,
    "",
    "Active",
    "a-state-added-by-a-later-release",
    "toString",
    "constructor",
    "hasOwnProperty",
    "__proto__",
  ]) {
    appState.set(state);
    expect(runtime.appState(), `${state}`).toBe("unknown");
  }
});

test("an AppState that is not available is unknown, and never subscribed to", () => {
  const appState = createFakeAppState("active");
  const addEventListener = vi.spyOn(appState.sdk, "addEventListener");

  appState.sdk.isAvailable = false;

  const runtime = create(appState);

  expect(runtime.appState()).toBe("unknown");
  expect(() => runtime.subscribeAppState(() => {})()).not.toThrow();
  expect(addEventListener).not.toHaveBeenCalled();
});

test("a Shift over an AppState that cannot be subscribed to still starts", async () => {
  const runtime = reactNativeRuntime({
    appState: {
      currentState: null,
      isAvailable: false,
      addEventListener: () => {
        throw new Error("Cannot use AppState when `isAvailable` is false.");
      },
    },
    randomUUID: () => crypto.randomUUID(),
  });

  const jobs = new Shift({
    namespace: "unavailable",
    runtime,
    queue: createMockQueue(),
    tasks: { work: task({ run: () => {} }) },
  });

  await expect(jobs.start()).resolves.toBeUndefined();
  await jobs.dispose();
});

test("a subscription hears every change and its unsubscribe removes only itself", () => {
  const appState = createFakeAppState();
  const runtime = create(appState);
  const first = vi.fn();
  const second = vi.fn();
  const unsubscribe = runtime.subscribeAppState(first);

  runtime.subscribeAppState(second);
  appState.set("background");
  expect(first).toHaveBeenCalledOnce();
  expect(second).toHaveBeenCalledOnce();
  unsubscribe();
  expect(appState.listenerCount()).toBe(1);
  appState.set("active");
  expect(first).toHaveBeenCalledOnce();
  expect(second).toHaveBeenCalledTimes(2);
});

test("an AppState that answers no subscription still unsubscribes quietly", () => {
  const runtime = reactNativeRuntime({
    appState: {
      currentState: undefined,
      isAvailable: true,
      addEventListener: () => undefined,
    },
    randomUUID: () => "id",
  });

  expect(() => runtime.subscribeAppState(() => {})()).not.toThrow();
});

test("identifiers come from the application and randomness from the host", () => {
  const runtime = reactNativeRuntime({
    appState: createFakeAppState().sdk,
    randomUUID: () => "from-the-application",
  });

  const random = vi.spyOn(Math, "random").mockReturnValue(0.25);

  expect(runtime.randomUUID()).toBe("from-the-application");
  expect(runtime.random()).toBe(0.25);
  random.mockRestore();
});

test("wall time and monotonic time are the host clocks", async () => {
  vi.useFakeTimers();

  try {
    const runtime = create();

    vi.setSystemTime(1_700_000_000_000);
    expect(runtime.now()).toBe(1_700_000_000_000);

    const before = runtime.monotonic();

    await vi.advanceTimersByTimeAsync(250);
    expect(runtime.monotonic() - before).toBe(250);
  } finally {
    vi.useRealTimers();
  }
});

test("a timer fires once after its delay, and cancel stops it", async () => {
  vi.useFakeTimers();

  try {
    const runtime = create();
    const fired = vi.fn();
    const cancelled = vi.fn();

    runtime.setTimer(fired, 10);
    runtime.setTimer(cancelled, 10).cancel();
    await vi.advanceTimersByTimeAsync(10);
    expect(fired).toHaveBeenCalledOnce();
    expect(cancelled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(fired).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});

test("every abort controller is new, and yielding resolves on a later turn", async () => {
  vi.useFakeTimers();

  try {
    const runtime = create();
    const first = runtime.createAbortController();

    first.abort();
    expect(runtime.createAbortController().signal.aborted).toBe(false);

    let yielded = false;

    const yielding = runtime.yieldToHost().then(() => {
      yielded = true;
    });

    await Promise.resolve();
    expect(yielded).toBe(false);
    await vi.runAllTimersAsync();
    await yielding;
    expect(yielded).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

/** Android stops the frames that fire timers some seconds after an app is hidden. An idle callback needs none. */
const hideApp = () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.stubGlobal("requestIdleCallback", (callback: () => void) =>
    setImmediate(callback),
  );
};

const showApp = () => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
};

/** Later turns without a timer, so that a wait for one fails an assertion instead of never ending. */
const passTurns = async (turns: number) => {
  for (let turn = 0; turn < turns; turn += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
};

test("yielding resolves on a later turn in a hidden app, where no timer fires", async () => {
  hideApp();

  try {
    let yielded = false;

    create()
      .yieldToHost()
      .then(
        () => {
          yielded = true;
        },
        () => {},
      );

    await Promise.resolve();
    expect(yielded).toBe(false);
    await passTurns(2);
    expect(yielded).toBe(true);
  } finally {
    showApp();
  }
});

test("a wake in a hidden app runs every job and ends, though no timer fires", async () => {
  hideApp();

  try {
    let ran = 0;
    const scheduler = createMockScheduler();

    const jobs = new Shift({
      namespace: "hidden",
      runtime: { ...create(), randomUUID: () => crypto.randomUUID() },
      queue: createMockQueue(),
      scheduler,
      tasks: {
        work: task({
          run: () => {
            ran += 1;
          },
        }),
      },
    });

    await jobs.task("work").enqueue();
    await jobs.task("work").enqueue();
    await jobs.task("work").enqueue();

    jobs.background.define();
    await jobs.background.enable();

    const wake = scheduler.controls.deliver();

    await passTurns(200);
    expect(ran).toBe(3);
    expect(await Promise.race([wake, Promise.resolve(null)])).toMatchObject({
      succeeded: 3,
      remaining: 0,
    });
    await jobs.dispose();
  } finally {
    showApp();
  }
});
