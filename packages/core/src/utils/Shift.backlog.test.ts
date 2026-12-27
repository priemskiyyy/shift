import { expect, test } from "vitest";
import { z } from "zod";

import { accepted } from "src/mock/accepted";
import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

test("jobs of a backlog that only got the rest of an opportunity are not quarantined", async () => {
  const runtime = createMockRuntime();
  const starts = new Map<string, number>();

  const jobs = createShift({
    namespace: "healthy-backlog",
    runtime,
    queue: createMockQueue(),
    tasks: {
      upload: task({
        run: (_input, context) => {
          const { id } = context.job;

          starts.set(id, (starts.get(id) ?? 0) + 1);

          return new Promise<void>((resolve) => {
            runtime.setTimer(resolve, 10_000);
          });
        },
      }),
    },
  });

  for (let index = 0; index < 20; index += 1) {
    accepted(await jobs.task("upload").enqueue());
  }

  await jobs.start();
  await runtime.advance(1_200_000);

  const page = await jobs.query({ states: ["succeeded"] }).read();

  expect(page.status === "ready" ? page.value.items.length : page).toBe(20);
  await jobs.dispose();
});

test("a handler that never ends is quarantined although a short job runs before it in every opportunity", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "endless-behind-short",
    runtime,
    queue: createMockQueue(),
    tasks: {
      short: task({ run: () => {} }),
      endless: task({
        run: (_input, context) =>
          new Promise<void>((resolve) => {
            context.signal.addEventListener("abort", () => resolve());
          }),
      }),
    },
  });

  const endless = accepted(await jobs.task("endless").enqueue());

  for (let pass = 0; pass < 6; pass += 1) {
    accepted(await jobs.task("short").enqueue({ priority: 5 }));

    const run = jobs.run();

    // The clock may only move once the endless handler was entered.
    for (let turn = 0; turn < 10; turn += 1) {
      await runtime.flush();
    }

    await runtime.advance(25_000);
    await run;
  }

  expect(await endless.read()).toMatchObject({
    value: { state: "quarantined", error: { code: "NO_PROGRESS" } },
  });
  await jobs.dispose();
});

test("a handler that never ends is stalled when it is alone, although its input took seconds to validate", async () => {
  const runtime = createMockRuntime();
  let isSlow = false;

  const input = z.number().refine(async () => {
    if (isSlow) {
      await new Promise<void>((resolve) => {
        runtime.setTimer(resolve, 4000);
      });
    }

    return true;
  });

  const jobs = createShift({
    namespace: "endless-slow-input",
    runtime,
    queue: createMockQueue(),
    tasks: { endless: task({ input, run: () => new Promise<void>(() => {}) }) },
  });

  const endless = accepted(await jobs.task("endless").enqueue(1));

  isSlow = true;

  const run = jobs.run();

  await runtime.advance(25_000);
  await run;
  isSlow = false;
  expect(await endless.read()).toMatchObject({
    value: { counts: { execution: 1, noProgress: 1 } },
  });
  await jobs.dispose();
});
