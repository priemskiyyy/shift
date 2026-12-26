import { expect, test } from "vitest";

import { accepted } from "src/mock/accepted";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { createMockScheduler } from "src/mock/createMockScheduler";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

test("stop() withdraws foreground demand without waiting for a native callback the system granted", async () => {
  const runtime = createMockRuntime();
  const scheduler = createMockScheduler();

  let started = () => {};

  let finish = () => {};

  let stopped = false;

  const running = new Promise<void>((resolve) => {
    started = resolve;
  });

  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });

  const jobs = createShift({
    namespace: "stop-native",
    runtime,
    scheduler,
    tasks: {
      slow: task({
        run: async () => {
          started();
          await finished;
        },
      }),
    },
  });

  jobs.background.define();
  await jobs.background.enable();
  accepted(await jobs.task("slow").enqueue());

  const delivery = scheduler.controls.deliver({ budget: { seconds: 30 } });

  await running;

  const stopping = jobs.stop().then(() => {
    stopped = true;
  });

  await runtime.flush();
  expect(stopped).toBe(true);
  finish();
  await delivery;
  await stopping;
  await jobs.dispose();
});
