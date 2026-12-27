import { expect, test } from "vitest";

import { accepted } from "src/mock/accepted";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

const tasks = { work: task({ run: () => {} }) };

test("stop() withdraws a start() that is still opening storage", async () => {
  let ran = 0;

  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "stop-while-starting",
    runtime,
    tasks: {
      work: task({
        run: () => {
          ran += 1;
        },
      }),
    },
  });

  const starting = jobs.start();

  await jobs.stop();
  await starting;
  accepted(await jobs.task("work").enqueue());
  await runtime.advance(5000);
  expect(ran).toBe(0);
  await jobs.dispose();
});

test("a start() after that stop() still starts", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "start-stop-start",
    runtime,
    tasks,
  });

  const first = jobs.start();
  const stopping = jobs.stop();
  const second = jobs.start();

  await Promise.all([first, stopping, second]);

  const job = accepted(await jobs.task("work").enqueue());

  await runtime.advance(2000);
  expect(await job.read()).toMatchObject({ value: { state: "succeeded" } });
  await jobs.dispose();
});
