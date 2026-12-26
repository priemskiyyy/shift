import { expect, test } from "vitest";

import { accepted } from "src/mock/accepted";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

test("a reloaded page keeps the view object of every job that did not change", async () => {
  const jobs = createShift({
    namespace: "views",
    tasks: { work: task({ run: () => {} }) },
  });

  const first = accepted(await jobs.task("work").enqueue());
  const second = accepted(await jobs.task("work").enqueue());
  const query = jobs.query();
  const before = await query.read();

  await second.cancel();

  const after = await query.read();

  if (before.status !== "ready" || after.status !== "ready") {
    throw new Error("The page did not load.");
  }

  const view = (page: typeof before, id: string) =>
    page.value.items.find((item) => item.id === id);

  expect(view(after, first.id)).toBe(view(before, first.id));
  expect(view(after, second.id)).not.toBe(view(before, second.id));
  expect(view(after, second.id)).toMatchObject({ state: "cancelled" });
  await jobs.dispose();
});
