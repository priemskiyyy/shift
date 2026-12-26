import { expect, test } from "vitest";

import { accepted } from "src/mock/accepted";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

// A host timer keeps its delay in 32 bits and fires at once above 2_147_483_647 milliseconds, about 24.8 days.

test("a task timeout no host timer can hold is refused when the task is declared", () => {
  expect(() => task({ timeout: { days: 30 }, run: () => {} })).toThrowError(
    expect.objectContaining({ code: "INVALID_CONFIGURATION" }),
  );
});

test("a task timeout of 24 days, which a host timer holds, is accepted", () => {
  expect(() => task({ timeout: { days: 24 }, run: () => {} })).not.toThrow();
});

test("a wait timeout no host timer can hold is refused instead of firing at once", async () => {
  const jobs = createShift({ tasks: { work: task({ run: () => {} }) } });
  const queued = accepted(await jobs.task("work").enqueue());

  try {
    await expect(queued.wait({ timeout: { days: 30 } })).rejects.toMatchObject({
      code: "INVALID_CONFIGURATION",
    });
  } finally {
    await jobs.dispose();
  }
});
