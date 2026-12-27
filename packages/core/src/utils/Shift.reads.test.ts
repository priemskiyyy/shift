import { expect, test } from "vitest";

import { accepted } from "src/mock/accepted";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

const tasks = { work: task({ run: () => {} }) };

test("two reads at once both resolve with what storage holds", async () => {
  const jobs = createShift({
    namespace: "two-reads",
    runtime: createMockRuntime(),
    tasks,
  });

  const job = accepted(await jobs.task("work").enqueue());
  const fresh = await Promise.all([job.read(), job.read()]);

  expect(fresh).toMatchObject([
    { status: "ready", value: { state: "queued" } },
    { status: "ready", value: { state: "queued" } },
  ]);

  await jobs.run();

  const later = await Promise.all([job.read(), job.read()]);

  expect(later).toMatchObject([
    { value: { state: "succeeded" } },
    { value: { state: "succeeded" } },
  ]);
  await jobs.dispose();
});

test("reading a missing job twice keeps the snapshot", async () => {
  const jobs = createShift({
    namespace: "missing-twice",
    runtime: createMockRuntime(),
    tasks,
  });

  const job = jobs.job("nobody");
  const first = await job.read();

  expect(first.status).toBe("missing");
  expect(await job.read()).toBe(first);
  await jobs.dispose();
});
