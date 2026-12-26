import { expect, test } from "vitest";
import { z } from "zod";

import { accepted } from "src/mock/accepted";
import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

test("a candidate that finds every slot busy waits for one instead of being skipped for the rest of the opportunity", async () => {
  const runtime = createMockRuntime();

  let started = () => {};

  let finishLong = () => {};

  let finishFirst = () => {};

  const ran: string[] = [];

  const longStarted = new Promise<void>((resolve) => {
    started = resolve;
  });

  const longDone = new Promise<void>((resolve) => {
    finishLong = resolve;
  });

  const firstDone = new Promise<void>((resolve) => {
    finishFirst = resolve;
  });

  const jobs = createShift({
    namespace: "busy-slots",
    runtime,
    limits: { concurrency: 2 },
    tasks: {
      long: task({
        run: async () => {
          started();
          await longDone;
        },
      }),
      plain: task({
        input: z.string(),
        run: async (name) => {
          ran.push(name);

          if (name === "first") {
            await firstDone;
          }
        },
      }),
    },
  });

  accepted(await jobs.task("long").enqueue());

  const opening = jobs.run({ budget: { seconds: 3 } });

  await longStarted;
  // The handler outlives its opportunity and keeps one of the two slots.
  await runtime.advance(3000);
  await opening;

  accepted(await jobs.task("plain").enqueue("first", { priority: 1 }));
  accepted(await jobs.task("plain").enqueue("second"));
  await runtime.advance(1000);

  const report = jobs.run({ budget: { seconds: 3 } });

  await runtime.advance(0);
  expect(ran).toEqual(["first"]);
  finishFirst();
  expect(await report).toMatchObject({ started: 2, succeeded: 2 });
  expect(ran).toEqual(["first", "second"]);
  finishLong();
  await jobs.dispose();
});

test("candidates claim the free slot in scan order even when an earlier one is slower to reach the claim", async () => {
  const runtime = createMockRuntime();
  const queue = createMockQueue();
  const ran: string[] = [];

  let started = () => {};

  let finishLong = () => {};

  let finishMigration = () => {};

  const longStarted = new Promise<void>((resolve) => {
    started = resolve;
  });

  const longDone = new Promise<void>((resolve) => {
    finishLong = resolve;
  });

  const migrationDone = new Promise<void>((resolve) => {
    finishMigration = resolve;
  });

  const old = createShift({
    namespace: "scan-order",
    runtime,
    queue,
    tasks: {
      upgraded: task({ version: 1, run: () => {} }),
    },
  });

  accepted(await old.task("upgraded").enqueue({ priority: 1 }));
  await old.dispose();

  const jobs = createShift({
    namespace: "scan-order",
    runtime,
    queue,
    limits: { concurrency: 2 },
    tasks: {
      long: task({
        run: async () => {
          started();
          await longDone;
        },
      }),
      upgraded: task({
        version: 2,
        migrations: {
          1: async ({ input, checkpoint }) => {
            await migrationDone;

            return { input, checkpoint };
          },
        },
        run: () => {
          ran.push("urgent");
        },
      }),
      fresh: task({
        run: () => {
          ran.push("later");
        },
      }),
    },
  });

  accepted(await jobs.task("long").enqueue());

  const opening = jobs.run({ budget: { seconds: 3 } });

  await longStarted;
  await runtime.advance(3000);
  await opening;
  accepted(await jobs.task("fresh").enqueue());
  await runtime.advance(1000);

  const report = jobs.run({ budget: { seconds: 20 } });

  await runtime.advance(0);
  finishMigration();
  expect(await report).toMatchObject({ started: 2 });
  expect(ran).toEqual(["urgent", "later"]);
  finishLong();
  await jobs.dispose();
});
