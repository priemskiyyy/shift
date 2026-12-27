import { expect, test } from "vitest";

import { accepted } from "src/mock/accepted";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

/** A phone that sleeps: its clock goes on, and no timer does. */
const createPhone = () => {
  const clock = createMockRuntime();
  let slept = 0;

  return {
    runtime: { ...clock, now: () => clock.now() + slept },
    sleep: (milliseconds: number) => {
      slept += milliseconds;
    },
  };
};

test("a job that slept with the application for longer than its lease is not blamed when the application hears that it left the foreground", async () => {
  const { runtime, sleep } = createPhone();
  let calls = 0;

  const jobs = createShift({
    namespace: "suspended",
    runtime,
    tasks: {
      upload: task({
        run: (_input, { signal }) => {
          calls += 1;

          return new Promise<void>((resolve) => {
            signal.addEventListener("abort", () => resolve());
          });
        },
      }),
    },
  });

  const job = accepted(await jobs.task("upload").enqueue());

  await jobs.start();
  await runtime.flush();

  for (const count of [1, 2, 3, 4]) {
    expect(calls).toBe(count);
    sleep(600_000);
    runtime.setAppState("background");
    await runtime.flush();
    expect(await job.read()).toMatchObject({
      value: {
        state: "queued",
        reason: "interruption-recovery",
        counts: { interruption: count, noProgress: 0 },
      },
    });

    runtime.setAppState("active");
    await runtime.advance(2000);
  }

  await jobs.dispose();
});
