import { expect, test } from "vitest";

import type { ShiftRuntime } from "src/types/ShiftRuntime";
import { accepted } from "src/mock/accepted";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

/** Counts live app-state subscriptions, so a test can see a listener that outlives its owner. */
const counting = (runtime: ShiftRuntime) => {
  let live = 0;

  return {
    runtime: {
      ...runtime,
      subscribeAppState: (listener: () => void) => {
        const unsubscribe = runtime.subscribeAppState(listener);
        let active = true;

        live += 1;

        return () => {
          if (active) {
            active = false;
            live -= 1;
          }

          unsubscribe();
        };
      },
    },
    live: () => live,
  };
};

test("stop() aborts a running foreground handler and withdraws the standing request", async () => {
  const runtime = createMockRuntime();
  let aborted = false;
  let calls = 0;

  const jobs = createShift({
    namespace: "stop-aborts",
    runtime,
    tasks: {
      work: task({
        run: (_input, context) => {
          calls += 1;

          return new Promise<void>((resolve) => {
            context.signal.addEventListener("abort", () => {
              aborted = true;
              resolve();
            });
          });
        },
      }),
    },
  });

  try {
    accepted(await jobs.task("work").enqueue());
    await jobs.start();
    await runtime.flush();
    expect(calls).toBe(1);

    await jobs.stop();
    expect(aborted).toBe(true);
    expect(runtime.pendingTimers()).toBe(0);

    accepted(await jobs.task("work").enqueue());
    await runtime.advance(5000);
    expect(calls).toBe(1);
  } finally {
    await jobs.dispose();
  }
});

test("run() with an already aborted signal starts nothing", async () => {
  let calls = 0;

  const jobs = createShift({
    namespace: "aborted-run",
    tasks: {
      work: task({
        run: () => {
          calls += 1;
        },
      }),
    },
  });

  try {
    accepted(await jobs.task("work").enqueue());

    const controller = new AbortController();

    controller.abort();
    expect(await jobs.run({ signal: controller.signal })).toMatchObject({
      started: 0,
    });
    expect(calls).toBe(0);
  } finally {
    await jobs.dispose();
  }
});

test("finished opportunities and a stopped Shift leave no app-state listener behind", async () => {
  const mock = createMockRuntime();
  const { runtime, live } = counting(mock);

  const jobs = createShift({
    namespace: "listener-leak",
    runtime,
    tasks: { work: task({ run: () => {} }) },
  });

  try {
    for (let index = 0; index < 3; index += 1) {
      accepted(await jobs.task("work").enqueue());
      await jobs.run();
    }

    expect(live()).toBe(0);

    await jobs.start();
    await mock.flush();
    await jobs.stop();
    expect(live()).toBe(0);
  } finally {
    await jobs.dispose();
  }
});

test("an observed job updates on a local commit at once, without waiting for the poll", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "local-push",
    runtime,
    tasks: { work: task({ run: () => {} }) },
  });

  try {
    const job = accepted(await jobs.task("work").enqueue());
    const unsubscribe = job.subscribe(() => {});

    await job.read();
    // The runner commits through the shared session; nothing refreshes this handle directly.
    await jobs.run();
    await runtime.flush();
    expect(job.get()).toMatchObject({ value: { state: "succeeded" } });
    unsubscribe();
  } finally {
    await jobs.dispose();
  }
});

test("the last observer to leave releases the app-state listener and the poll timer", async () => {
  const mock = createMockRuntime();
  const { runtime, live } = counting(mock);

  const jobs = createShift({
    namespace: "observer-leak",
    runtime,
    tasks: { work: task({ run: () => {} }) },
  });

  try {
    const job = accepted(await jobs.task("work").enqueue());
    const first = job.subscribe(() => {});
    const second = jobs.query().subscribe(() => {});

    await mock.flush();
    expect(live()).toBe(1);
    expect(mock.pendingTimers()).toBe(1);

    first();
    second();
    expect(live()).toBe(0);
    expect(mock.pendingTimers()).toBe(0);
  } finally {
    await jobs.dispose();
  }
});
