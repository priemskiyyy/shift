import { expect, test } from "vitest";

import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { MAXIMUM_BUDGET, MINIMUM_BUDGET } from "src/utils/constants/defaults";
import {
  MAXIMUM_CAPACITY,
  MAXIMUM_CONCURRENCY,
} from "src/utils/constants/limits";
import type { OwnerHandle } from "src/utils/internal/owners/OwnerHandle";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

test("a destructured task accessor keeps working, like every other member", async () => {
  const jobs = createShift({
    namespace: "destructure",
    tasks: { work: task({ run: () => {} }) },
  });

  const { task: taskOf } = jobs;

  expect(taskOf("work").id).toBe("work");
  await jobs.dispose();
});

test("a task named like an Object.prototype member is an ordinary task", async () => {
  const jobs = createShift({
    namespace: "prototype-names",
    tasks: { constructor: task({ run: () => {} }) },
  });

  expect(jobs.task("constructor").id).toBe("constructor");
  expect(jobs.task("constructor")).toBe(jobs.task("constructor"));
  await jobs.dispose();
});

test("a retry count error names the option the caller wrote", () => {
  expect(() => task({ retry: { maxRetries: -1 }, run: () => {} })).toThrow(
    /retry\.maxRetries/,
  );
});

test("a duration error names the option it came from", () => {
  expect(() =>
    task({ timeout: { seconds: Number.NaN }, run: () => {} }),
  ).toThrow(/^The task timeout must be/);
});

test("a whole-value configuration error reads as one sentence", () => {
  expect(() =>
    createShift({
      namespace: "",
      tasks: {},
    }),
  ).toThrow(/^The namespace must contain 1 to 200 characters\.$/);
});

test("an unregistered task name says where to register it", () => {
  const jobs = createShift({
    namespace: "unregistered",
    tasks: { work: task({ run: () => {} }) },
  });

  // @ts-expect-error the registry type refuses an unknown task name.
  expect(() => jobs.task("missing")).toThrow(
    'The task "missing" is not registered. Add it to the tasks option of new Shift().',
  );
});

test("a limit error names the option and quotes the limit the code enforces", async () => {
  const create = (limits: { concurrency?: number; capacity?: number }) =>
    createShift({
      namespace: "limits",
      limits,
      tasks: {},
    });

  expect(() => create({ concurrency: 0 })).toThrow(
    `limits.concurrency must be an integer from 1 to ${MAXIMUM_CONCURRENCY}.`,
  );
  expect(() => create({ capacity: 0 })).toThrow(
    `limits.capacity must be an integer from 1 to ${MAXIMUM_CAPACITY}.`,
  );

  const jobs = create({});

  await expect(jobs.run({ budget: { seconds: 1 } })).rejects.toThrow(
    `run() needs a budget between ${MINIMUM_BUDGET / 1000} and ${MAXIMUM_BUDGET / 1000} seconds.`,
  );
  await jobs.dispose();
});

test("an owner refusal says whether the generation was never activated, is paused or is revoked", async () => {
  const jobs = createShift({
    namespace: "owner-messages",
    tasks: { work: task({ owned: true, run: () => {} }) },
  });

  const refusal = async (owner: OwnerHandle) => {
    const answer = await jobs.task("work").enqueue({ owner });

    if (answer.status !== "rejected") {
      return "";
    }

    return answer.error.message;
  };

  const never = jobs.owners.get({ key: ["crew", "ada"], generation: "never" });

  const owner = await jobs.owners.activate({
    key: ["crew", "bob"],
    generation: "one",
  });

  expect(await refusal(never)).toMatch(/never activated/);
  await owner.pause();
  expect(await refusal(owner)).toMatch(/paused\. Resume it/);
  await owner.resume();
  await owner.revoke();
  expect(await refusal(owner)).toMatch(/revoked\. Activate a new generation/);
  await jobs.dispose();
});

test("a full queue names limits.capacity and what to do about it", async () => {
  const jobs = createShift({
    namespace: "full",
    limits: { capacity: 1 },
    tasks: { work: task({ run: () => {} }) },
  });

  await jobs.task("work").enqueue();

  expect(await jobs.task("work").enqueue()).toMatchObject({
    status: "rejected",
    error: {
      code: "CAPACITY",
      message: expect.stringMatching(
        /limits\.capacity of 1\..*raise limits\.capacity/,
      ),
    },
  });
  await jobs.dispose();
});

test("an installation binding mismatch says which way the namespace differs", async () => {
  const runtime = createMockRuntime();
  const tasks = { work: task({ run: () => {} }) };

  const open = async (installation: boolean, queue = createMockQueue()) => {
    const jobs = createShift({
      namespace: "binding-messages",
      runtime,
      queue,
      tasks,
      ...(installation ? { installation: { identity: null } } : {}),
    });

    await jobs.ready().catch(() => {});

    return { jobs, queue };
  };

  const bound = await open(true);

  await bound.jobs.dispose();

  const dropped = await open(false, bound.queue);

  await expect(dropped.jobs.ready()).rejects.toThrow(
    /requires an installation binding, so new Shift\(\) needs the installation option/,
  );
  await dropped.jobs.dispose();

  const plain = await open(false);

  await plain.jobs.dispose();

  const added = await open(true, plain.queue);

  await expect(added.jobs.ready()).rejects.toThrow(
    /created without an installation binding/,
  );
  await added.jobs.dispose();
});

test("a different installation identity says its jobs stay blocked", async () => {
  const jobs = createShift({
    namespace: "identity-messages",
    installation: { identity: null },
    tasks: {},
  });

  await jobs.installation.verify({ identity: "first" });
  await expect(
    jobs.installation.verify({ identity: "second" }),
  ).rejects.toThrow(/jobs stay blocked/);
  await jobs.dispose();
});

test("background control without a scheduler says to pass the scheduler option", async () => {
  const jobs = createShift({
    namespace: "no-scheduler",
    tasks: {},
  });

  expect(() => jobs.background.define()).toThrow(/scheduler option/);
  await expect(jobs.background.enable()).rejects.toThrow(/scheduler option/);
  await jobs.dispose();
});
