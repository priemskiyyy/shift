import { expect, test } from "vitest";
import { z } from "zod";

import type { QueueAdapter } from "src/types/QueueAdapter";
import { accepted } from "src/mock/accepted";
import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { SUBMIT_TIMEOUT } from "src/utils/constants/defaults";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

test("a job whose stored input stops passing its schema is incompatible, not an error, and its page stays readable", async () => {
  let strict = false;

  const jobs = createShift({
    namespace: "schema-drift",
    tasks: {
      send: task({
        input: z.object({ text: z.string() }).refine(() => !strict),
        run: () => {},
      }),
    },
  });

  const job = accepted(await jobs.task("send").enqueue({ text: "hi" }));

  strict = true;
  expect(await jobs.run()).toMatchObject({ quarantined: 1 });
  expect(await job.read()).toMatchObject({
    status: "ready",
    value: {
      state: "quarantined",
      payload: "incompatible",
      reason: "schema",
      error: { code: "INVALID_INPUT" },
      input: null,
    },
  });
  expect(await jobs.query().read()).toMatchObject({ status: "ready" });
  await jobs.dispose();
});

test("an enqueue whose storage never answers resolves unknown instead of hanging", async () => {
  const runtime = createMockRuntime();
  const healthy = createMockQueue();
  let stall = false;

  const queue: QueueAdapter = {
    ...healthy,
    open: async (request) => {
      const session = await healthy.open(request);
      const submit = session.submit;

      session.submit = (submission) => {
        if (stall) {
          return new Promise(() => {});
        }

        return submit(submission);
      };

      return session;
    },
  };

  const jobs = createShift({
    namespace: "stalled-storage",
    runtime,
    queue,
    tasks: { work: task({ run: () => {} }) },
  });

  await jobs.ready();
  stall = true;

  const answer = jobs.task("work").enqueue({ request: { id: "stalled" } });

  await runtime.advance(SUBMIT_TIMEOUT);
  expect(await answer).toEqual({
    status: "unknown",
    request: { id: "stalled" },
  });
  await jobs.dispose();
});

test("identities that differ only in a lone surrogate are refused, because SQLite would merge them", async () => {
  const jobs = createShift({
    namespace: "surrogates",
    tasks: { work: task({ run: () => {} }) },
  });

  expect(
    await jobs.task("work").enqueue({ request: { id: "request-\uD800" } }),
  ).toMatchObject({ status: "rejected", error: { code: "VALIDATION" } });
  await expect(
    jobs.owners.activate({ key: ["crew"], generation: "generation-\uDBFF" }),
  ).rejects.toMatchObject({ code: "VALIDATION" });
  expect(
    await jobs.task("work").enqueue({ request: { id: "request-😀" } }),
  ).toMatchObject({ status: "accepted" });
  await jobs.dispose();
});

test("a NUL character in an id is refused, because expo-sqlite on iOS cuts the text there and would merge two of them", async () => {
  const jobs = createShift({
    namespace: "nul",
    tasks: { work: task({ run: () => {} }) },
  });

  const enqueued = await Promise.all([
    jobs.task("work").enqueue({ request: { id: "request\0one" } }),
    jobs.task("work").enqueue({ effect: { key: "effect\0one" } }),
  ]);

  for (const answer of enqueued) {
    expect(answer).toMatchObject({
      status: "rejected",
      error: { code: "VALIDATION" },
    });
  }

  await expect(
    jobs.owners.activate({ key: ["crew"], generation: "generation\0one" }),
  ).rejects.toMatchObject({ code: "VALIDATION" });
  await jobs.dispose();
});

test("a NUL character in a key part or in the input is data and stays", async () => {
  const jobs = createShift({
    namespace: "nul-data",
    tasks: { work: task({ input: z.string(), run: () => {} }) },
  });

  await jobs.owners.activate({ key: ["crew\0one"], generation: "one" });

  const owner = jobs.owners.get({ key: ["crew\0one"], generation: "one" });

  expect(await owner.read()).toMatchObject({
    status: "ready",
    value: { key: ["crew\0one"] },
  });
  expect(
    await accepted(await jobs.task("work").enqueue("a\0b")).read(),
  ).toMatchObject({ value: { input: "a\0b" } });
  await jobs.dispose();
});
