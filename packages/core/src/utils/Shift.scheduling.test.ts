import { expect, test } from "vitest";

import type { QueueAdapter } from "src/types/QueueAdapter";
import type { RunReport } from "src/types/RunReport";
import { accepted } from "src/mock/accepted";
import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { createMockScheduler } from "src/mock/createMockScheduler";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

const start = (queue: QueueAdapter, options: { signature: string }) => {
  const runtime = createMockRuntime();
  const scheduler = createMockScheduler();
  const ran: string[] = [];

  const jobs = createShift({
    namespace: "registration-options",
    runtime,
    queue,
    scheduler: { ...scheduler, ...options },
    tasks: {
      sync: task({
        run: (_input, context) => {
          ran.push(context.job.id);
        },
      }),
    },
  });

  jobs.background.define();

  return { runtime, scheduler, jobs, ran };
};

test("after an update with other registration options a refresh adopts them, and wakes serve again", async () => {
  const queue = createMockQueue();
  const before = start(queue, { signature: "every 15 minutes" });

  await before.jobs.background.enable();

  const job = accepted(await before.jobs.task("sync").enqueue());

  await before.jobs.dispose();

  const after = start(queue, { signature: "every hour" });

  after.runtime.setAppState("background");
  await after.scheduler.controls.deliver();
  expect(after.ran).toEqual([]);

  expect(await after.jobs.background.refresh()).toMatchObject({
    status: "ready",
    desired: { enabled: true, signature: "every hour", revision: 2 },
    observed: { registered: true, issues: [] },
  });

  await after.scheduler.controls.deliver();
  expect(after.ran).toEqual([job.id]);

  expect(await after.jobs.background.refresh()).toMatchObject({
    desired: { revision: 2 },
  });
  await after.jobs.dispose();
});

test("an update with other registration options never turns background delivery on", async () => {
  const queue = createMockQueue();
  const before = start(queue, { signature: "every 15 minutes" });

  await before.jobs.background.enable();
  await before.jobs.background.disable();
  await before.jobs.dispose();

  const after = start(queue, { signature: "every hour" });

  expect(await after.jobs.background.refresh()).toMatchObject({
    desired: { enabled: false, signature: "every 15 minutes", revision: 2 },
    observed: { registered: false },
  });
  await after.jobs.dispose();
});

test("looking at the registration adopts nothing", async () => {
  const queue = createMockQueue();
  const before = start(queue, { signature: "every 15 minutes" });

  await before.jobs.background.enable();
  await before.jobs.dispose();

  const after = start(queue, { signature: "every hour" });

  expect(await after.jobs.background.inspect()).toMatchObject({
    desired: { signature: "every 15 minutes", revision: 1 },
  });
  await after.jobs.dispose();
});

test("a native opportunity that is cut off reports after its interruption is stored, or after two seconds", async () => {
  const runtime = createMockRuntime();
  const scheduler = createMockScheduler();
  const storage = createMockQueue();
  let held = Promise.resolve();

  let release = () => {};

  const hold = () => {
    held = new Promise((resolve) => {
      release = resolve;
    });
  };

  const queue: QueueAdapter = {
    ...storage,
    open: async (request) => {
      const session = await storage.open(request);
      const { settle } = session;

      session.settle = async (command) => {
        await held;

        return settle(command);
      };

      return session;
    },
  };

  const jobs = createShift({
    namespace: "cut-off",
    runtime,
    queue,
    scheduler,
    tasks: {
      upload: task({
        run: (_input, context) =>
          new Promise<void>((resolve) => {
            context.signal.addEventListener("abort", () => resolve());
          }),
      }),
    },
  });

  jobs.background.define();
  await jobs.background.enable();
  await jobs.task("upload").enqueue();

  const delivered: Promise<void>[] = [];

  const wake = async () => {
    const controller = runtime.createAbortController();
    let report: RunReport | null = null;

    const deliver = async () => {
      report = await scheduler.controls.deliver({ signal: controller.signal });
    };

    hold();
    delivered.push(deliver());
    await runtime.flush();
    controller.abort();
    await runtime.flush();

    return () => report;
  };

  const first = await wake();

  expect(first()).toBeNull();
  release();
  await runtime.flush();
  expect(first()).toMatchObject({ started: 1, interrupted: 1 });

  await runtime.advance(1000);

  const second = await wake();

  await runtime.advance(1999);
  expect(second()).toBeNull();
  await runtime.advance(1);
  expect(second()).toMatchObject({ started: 1, interrupted: 0 });
  release();
  await Promise.all(delivered);
  await jobs.dispose();
});
