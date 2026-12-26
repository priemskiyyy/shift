import type { JobPage, Observed } from "@priemskiyyy/shift";
import { Shift, ShiftError, task } from "@priemskiyyy/shift";
import { PermanentJobError } from "@priemskiyyy/shift";
import {
  createMockRuntime,
  createMockScheduler,
  accepted,
  createMockQueue,
} from "@priemskiyyy/shift/mock";
import { expect, test } from "vitest";
import { z } from "zod";

import type { DevtoolsSource } from "src/types/DevtoolsSource";
import { devtools } from "src/devtools";

test("inspector subscriptions are passive, bounded and exclude job payloads", async () => {
  const runtime = createMockRuntime();
  const scheduler = createMockScheduler();
  let calls = 0;

  const jobs = new Shift({
    namespace: "inspector",
    queue: createMockQueue(),
    runtime,
    scheduler,
    tasks: {
      privateWork: task({
        version: 1,
        input: z.string(),
        run: () => {
          calls += 1;
        },
      }),
    },
  });

  const inspector = devtools(jobs);

  expect(jobs.status.get()).toEqual({ status: "uninitialized" });

  const unsubscribe = inspector.subscribe(() => {});
  const second = inspector.subscribe(() => {});

  accepted(await jobs.task("privateWork").enqueue("payload-not-for-devtools"));
  await inspector.read();
  expect(inspector.get().queue).toMatchObject({
    status: "ready",
    value: { items: [{ state: "queued" }] },
  });
  expect(JSON.stringify(inspector.get())).not.toContain(
    "payload-not-for-devtools",
  );
  expect(calls).toBe(0);
  expect(scheduler.controls.registered()).toBe(false);
  unsubscribe();
  unsubscribe();
  second();
  expect(runtime.pendingTimers()).toBe(0);
  inspector.dispose();
  inspector.subscribe(() => {})();
  await jobs.dispose();
});

test("the inspector shows the newest bounded page as a frozen snapshot without effect keys", async () => {
  const jobs = new Shift({
    namespace: "inspector-newest",
    queue: createMockQueue(),
    runtime: createMockRuntime(),
    tasks: { work: task({ run: () => {} }) },
  });

  const inspector = devtools(jobs);
  const unsubscribe = inspector.subscribe(() => {});

  let newest = "";

  for (let index = 0; index < 51; index += 1) {
    newest = accepted(
      await jobs.task("work").enqueue({ effect: { key: `secret-${index}` } }),
    ).id;
  }

  await inspector.read();

  const { queue } = inspector.get();

  if (queue.status !== "ready") {
    throw new Error("The inspector page did not load.");
  }

  expect(queue.value.items).toHaveLength(50);
  expect(queue.value.items[0]).toMatchObject({
    id: newest,
    effect: { outcome: "not-started" },
  });
  expect(JSON.stringify(queue)).not.toContain("secret-");
  expect(Object.isFrozen(inspector.get())).toBe(true);
  expect(Object.isFrozen(queue.value.items)).toBe(true);
  expect(Object.isFrozen(queue.value.items[0])).toBe(true);
  unsubscribe();
  inspector.dispose();
  await jobs.dispose();
});

test("a failed job shows its error code and category without its message", async () => {
  const jobs = new Shift({
    namespace: "inspector-failure",
    queue: createMockQueue(),
    runtime: createMockRuntime(),
    tasks: {
      work: task({
        run: () => {
          throw new PermanentJobError("secret-detail");
        },
      }),
    },
  });

  const inspector = devtools(jobs);
  const unsubscribe = inspector.subscribe(() => {});

  accepted(await jobs.task("work").enqueue());
  await jobs.run();
  await inspector.read();

  const { queue } = inspector.get();

  if (queue.status !== "ready") {
    throw new Error("The inspector page did not load.");
  }

  expect(queue.value.items[0]).toMatchObject({
    state: "failed",
    error: { code: "TASK_FAILED", category: "application" },
  });
  expect(JSON.stringify(queue)).not.toContain("secret-detail");
  unsubscribe();
  inspector.dispose();
  await jobs.dispose();
});

test("the snapshot is frozen from the start and keeps its identity across resubscription", async () => {
  const jobs = new Shift({
    namespace: "inspector-identity",
    queue: createMockQueue(),
    runtime: createMockRuntime(),
    tasks: { work: task({ run: () => {} }) },
  });

  const inspector = devtools(jobs);

  expect(Object.isFrozen(inspector.get())).toBe(true);
  expect(Object.isFrozen(inspector.get().queue)).toBe(true);
  expect(inspector.get().queue).toEqual({ status: "uninitialized" });

  accepted(await jobs.task("work").enqueue());

  const unsubscribe = inspector.subscribe(() => {});

  await inspector.read();

  const settled = inspector.get();

  unsubscribe();
  inspector.subscribe(() => {})();
  expect(inspector.get()).toBe(settled);
  await jobs.dispose();
});

test("a queue error is reported without the driver error that caused it", () => {
  const failure = new ShiftError({
    code: "QUEUE_IO",
    message: "The queue could not be read.",
    cause: new Error("SELECT secret FROM /private/queue.db"),
  });

  const observed: Observed<JobPage> = {
    status: "error",
    error: failure,
    previous: null,
  };

  const source: DevtoolsSource = {
    query: () => ({
      get: () => observed,
      subscribe: () => () => {},
      read: async () => observed,
    }),
    background: {
      status: {
        get: () => ({ status: "uninitialized" }),
        subscribe: () => () => {},
      },
    },
    diagnostics: { get: () => [], subscribe: () => () => {} },
  };

  const inspector = devtools(source);

  inspector.subscribe(() => {})();

  const { queue } = inspector.get();

  if (queue.status !== "error") {
    throw new Error("The inspector did not report the error.");
  }

  expect(queue.error).toMatchObject({
    code: "QUEUE_IO",
    message: "The queue could not be read.",
  });
  expect(queue.error).not.toBe(failure);
  expect(queue.error.cause).toBeUndefined();
  expect(Object.isFrozen(queue.error)).toBe(true);
});

test("a failed job whose payload was pruned still shows its error code", async () => {
  const runtime = createMockRuntime();
  const queue = createMockQueue();

  const work = task({
    run: () => {
      throw new PermanentJobError("refused");
    },
  });

  const first = new Shift({
    namespace: "inspector-pruned",
    runtime,
    queue,
    tasks: { work },
  });

  accepted(await first.task("work").enqueue());
  await first.run();
  await runtime.advance(2 * 60 * 60 * 1000);
  await first.dispose();

  const second = new Shift({
    namespace: "inspector-pruned",
    runtime,
    queue,
    tasks: { work },
    retention: { payload: { hours: 1 } },
  });

  const inspector = devtools(second);
  const unsubscribe = inspector.subscribe(() => {});

  await second.start();
  await runtime.flush();
  await inspector.read();
  expect(inspector.get().queue).toMatchObject({
    status: "ready",
    value: {
      items: [
        { state: "failed", payload: "pruned", error: { code: "TASK_FAILED" } },
      ],
    },
  });
  unsubscribe();
  inspector.dispose();
  await second.dispose();
});

test("disposing an inspector that still has subscribers releases its polling and stops publishing", async () => {
  const runtime = createMockRuntime();

  const jobs = new Shift({
    namespace: "inspector-dispose",
    queue: createMockQueue(),
    runtime,
    tasks: { work: task({ run: () => {} }) },
  });

  const inspector = devtools(jobs);
  let notified = 0;

  inspector.subscribe(() => {
    notified += 1;
  });
  await inspector.read();
  expect(runtime.pendingTimers()).toBeGreaterThan(0);

  inspector.dispose();
  expect(runtime.pendingTimers()).toBe(0);

  const before = notified;

  accepted(await jobs.task("work").enqueue());
  await runtime.advance(5000);
  expect(notified).toBe(before);
  await jobs.dispose();
});

test("an inspector over a disposed Shift reports a disposed queue", async () => {
  const jobs = new Shift({
    namespace: "inspector-disposed",
    queue: createMockQueue(),
    runtime: createMockRuntime(),
    tasks: { work: task({ run: () => {} }) },
  });

  await jobs.dispose();
  expect(devtools(jobs).get().queue).toEqual({
    status: "disposed",
    previous: null,
  });
});
