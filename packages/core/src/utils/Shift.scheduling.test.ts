import { expect, test } from "vitest";

import type { QueueAdapter } from "src/types/QueueAdapter";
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
