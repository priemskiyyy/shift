import { expect, test } from "vitest";
import { z } from "zod";

import type { Migration } from "src/types/Migration";
import type { TaskDefinition } from "src/types/TaskDefinition";
import { accepted } from "src/mock/accepted";
import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { REVIVAL_BATCH } from "src/utils/constants/defaults";
import { Shift } from "src/utils/Shift";
import { task } from "src/utils/task";

const previous = z.object({ collection: z.string() });
const current = z.object({ collection: z.string(), pageSize: z.number() });

const upgraded: Migration = ({ input }) => ({
  input: { ...previous.parse(input), pageSize: 50 },
  checkpoint: undefined,
});

const broken: Migration = () => {
  throw new TypeError("x.map is not a function");
};

const setup = () => {
  const runtime = createMockRuntime();
  const queue = createMockQueue();
  const ran: number[] = [];

  const open = <TDefinition extends TaskDefinition>(definition: TDefinition) =>
    new Shift({
      namespace: "revival",
      runtime,
      queue,
      tasks: { sync: definition },
    });

  const second = (migration: Migration) =>
    task({
      version: 2,
      input: current,
      migrations: { 1: migration },
      run: ({ pageSize }) => {
        ran.push(pageSize);
      },
    });

  const stored = async () => {
    const before = open(task({ version: 1, input: previous, run: () => {} }));

    const job = accepted(
      await before.task("sync").enqueue({ collection: "a" }),
    );

    await before.dispose();

    return job.id;
  };

  return { runtime, ran, open, second, stored };
};

test("a job a throwing migration quarantined is migrated and run once the next start ships the fix", async () => {
  const { runtime, ran, open, second, stored } = setup();
  const id = await stored();
  const failing = open(second(broken));

  await failing.run();
  await failing.dispose();
  await runtime.advance(1_000);

  const fixed = open(second(upgraded));

  try {
    expect(await fixed.task("sync").job(id).read()).toMatchObject({
      value: { state: "quarantined", error: { code: "MIGRATION_FAILED" } },
    });
    expect(await fixed.run()).toMatchObject({ started: 1, succeeded: 1 });
    expect(ran).toEqual([50]);
  } finally {
    await fixed.dispose();
  }
});

test("a job quarantined for a schema changed without a new version runs after the version is bumped with a migration", async () => {
  const { ran, open, second, stored } = setup();
  const id = await stored();
  const forgotten = open(task({ version: 1, input: current, run: () => {} }));

  expect(await forgotten.run()).toMatchObject({ quarantined: 1 });
  await forgotten.dispose();

  const bumped = open(second(upgraded));

  try {
    expect(await bumped.run()).toMatchObject({ started: 1, succeeded: 1 });
    expect(await bumped.task("sync").job(id).read()).toMatchObject({
      value: { state: "succeeded", task: { version: 2 } },
    });
    expect(ran).toEqual([50]);
  } finally {
    await bumped.dispose();
  }
});

test("a migration that still fails leaves its quarantined job untouched at every start", async () => {
  const { open, second, stored } = setup();
  const id = await stored();
  const revisions: number[] = [];

  for (let start = 0; start < 3; start += 1) {
    const jobs = open(second(broken));

    await jobs.run();

    const read = await jobs.task("sync").job(id).read();

    if (read.status !== "ready") {
      throw new Error("The job did not load.");
    }

    revisions.push(read.value.revision);
    await jobs.dispose();
  }

  expect(new Set(revisions).size).toBe(1);
});

test("a restart that ships no newer task version leaves a quarantined job untouched", async () => {
  const { open, stored } = setup();
  const id = await stored();
  const revisions: number[] = [];

  for (let start = 0; start < 2; start += 1) {
    const jobs = open(task({ version: 1, input: current, run: () => {} }));

    await jobs.run();

    const read = await jobs.task("sync").job(id).read();

    if (read.status !== "ready") {
      throw new Error("The job did not load.");
    }

    expect(read.value).toMatchObject({
      state: "quarantined",
      error: { code: "INVALID_INPUT" },
    });

    revisions.push(read.value.revision);
    await jobs.dispose();
  }

  expect(new Set(revisions).size).toBe(1);
});

test("a job quarantined for another reason stays quarantined when the task version moves", async () => {
  const { runtime, ran, open, second, stored } = setup();
  const id = await stored();

  const rejecting = open(
    task({
      version: 1,
      input: previous,
      output: z.object({ pages: z.number() }),
      run: () => ({ pages: Number.NaN }),
    }),
  );

  expect(await rejecting.run()).toMatchObject({ quarantined: 1 });
  await rejecting.dispose();
  await runtime.advance(1_000);

  const bumped = open(second(upgraded));

  try {
    expect(await bumped.run()).toMatchObject({ started: 0 });
    expect(await bumped.task("sync").job(id).read()).toMatchObject({
      value: { state: "quarantined", error: { code: "INVALID_OUTPUT" } },
    });
    expect(ran).toEqual([]);
  } finally {
    await bumped.dispose();
  }
});

test("a rescuable job behind more than a page of other quarantined jobs is still found", async () => {
  const runtime = createMockRuntime();
  const queue = createMockQueue();
  const ran: number[] = [];

  const noisy = task({
    output: z.object({ pages: z.number() }),
    run: () => ({ pages: Number.NaN }),
  });

  const first = new Shift({
    namespace: "revival",
    runtime,
    queue,
    tasks: {
      noisy,
      sync: task({ version: 1, input: previous, run: () => {} }),
    },
  });

  for (let index = 0; index < REVIVAL_BATCH + 1; index += 1) {
    accepted(await first.task("noisy").enqueue());
  }

  const stored = accepted(
    await first.task("sync").enqueue({ collection: "a" }),
  );

  await first.dispose();

  const failing = new Shift({
    namespace: "revival",
    runtime,
    queue,
    tasks: {
      noisy,
      sync: task({
        version: 2,
        input: current,
        migrations: { 1: broken },
        run: () => {},
      }),
    },
  });

  expect(await failing.run()).toMatchObject({ quarantined: REVIVAL_BATCH + 1 });
  await failing.dispose();

  const next = new Shift({
    namespace: "revival",
    runtime,
    queue,
    tasks: {
      noisy,
      sync: task({
        version: 2,
        input: current,
        migrations: { 1: upgraded },
        run: ({ pageSize }) => {
          ran.push(pageSize);
        },
      }),
    },
  });

  try {
    expect(await next.run()).toMatchObject({ succeeded: 1 });
    expect(ran).toEqual([50]);
    expect(await next.task("sync").job(stored.id).read()).toMatchObject({
      value: { state: "succeeded" },
    });
  } finally {
    await next.dispose();
  }
});
