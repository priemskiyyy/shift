import { expect, test } from "vitest";
import { z } from "zod";

import { accepted } from "src/mock/accepted";
import { createShift } from "src/utils/Shift.fixture";
import { ShiftError } from "src/utils/ShiftError";
import { task } from "src/utils/task";

const createJobs = (namespace = "errors") =>
  createShift({
    namespace,
    tasks: {
      work: task({ version: 1, input: z.string(), run: () => {} }),
    },
  });

test("invalid construction options throw a ShiftError carrying the validation failure as its cause", () => {
  expect(() => createJobs("")).toThrowError(ShiftError);

  try {
    createJobs("");
  } catch (error) {
    expect(error).toMatchObject({ code: "INVALID_CONFIGURATION" });
    expect(error).toHaveProperty("cause");
  }
});

test("invalid queries, enqueue options and cancellation reasons report VALIDATION instead of a raw schema error", async () => {
  const jobs = createJobs();

  expect(() => jobs.query({ limit: -1 })).toThrowError(
    expect.objectContaining({ code: "VALIDATION" }),
  );

  // @ts-expect-error the type bounds priority, and the runtime still validates it.
  const rejected = await jobs.task("work").enqueue("a", { priority: 99 });

  expect(rejected).toMatchObject({
    status: "rejected",
    error: { code: "VALIDATION" },
  });

  const handle = accepted(await jobs.task("work").enqueue("a"));

  await expect(handle.cancel({ reason: "" })).rejects.toMatchObject({
    code: "VALIDATION",
  });
  await jobs.dispose();
});

test("handles requested after disposal report a disposed snapshot instead of throwing", async () => {
  const jobs = createJobs();
  const handle = accepted(await jobs.task("work").enqueue("a"));

  await jobs.dispose();

  expect(() => jobs.task("work")).not.toThrow();
  expect(() => jobs.job(handle.id)).not.toThrow();
  expect(() => jobs.query()).not.toThrow();
  expect(() =>
    jobs.owners.get({ key: ["account"], generation: "one" }),
  ).not.toThrow();

  const late = jobs.task("work").job("late");
  const unsubscribe = late.subscribe(() => {});

  expect(await late.read()).toMatchObject({ status: "disposed" });
  expect(await jobs.query().read()).toMatchObject({ status: "disposed" });
  unsubscribe();
});

test("optional fields set to undefined are accepted, and a schema failure names the field but not its value", async () => {
  const jobs = createShift({
    namespace: "optional-fields",
    tasks: {
      upload: task({
        input: z.object({ id: z.string(), note: z.string().optional() }),
        output: z.object({ url: z.string(), etag: z.string().optional() }),
        run: () => ({ url: "https://example.test", etag: undefined }),
      }),
    },
  });

  const queued = accepted(
    await jobs.task("upload").enqueue({ id: "a", note: undefined }),
  );

  await jobs.run();
  expect(await queued.read()).toMatchObject({
    value: { state: "succeeded", output: { url: "https://example.test" } },
  });

  // @ts-expect-error the id must be a string.
  const rejected = await jobs.task("upload").enqueue({ id: 123456789 });

  expect(rejected).toMatchObject({
    status: "rejected",
    error: {
      code: "VALIDATION",
      message: "The task schema rejected the value at id.",
    },
  });
  expect(JSON.stringify(rejected)).not.toContain("123456789");
  await jobs.dispose();
});

test("a rejected enqueue option is named by its path, never by its value", async () => {
  const jobs = createJobs("messages");

  expect(
    await jobs
      .task("work")
      // @ts-expect-error "secs" is not a Duration unit.
      .enqueue("a", { timing: { delay: { secs: 1 } } }),
  ).toMatchObject({
    status: "rejected",
    error: {
      message:
        "The enqueue options are not valid at timing.delay (unknown secs).",
    },
  });
  await jobs.dispose();
});

test("reusing a request id for another enqueue is a SUBMISSION_CONFLICT that says what changed", async () => {
  const jobs = createJobs("conflict");

  const first = accepted(
    await jobs.task("work").enqueue("a", { request: { id: "r1" } }),
  );

  expect(first.id).toBeTypeOf("string");
  expect(
    await jobs.task("work").enqueue("b", { request: { id: "r1" } }),
  ).toMatchObject({
    status: "rejected",
    error: {
      code: "SUBMISSION_CONFLICT",
      message:
        "This request id was already used for a different enqueue: the input, owner or options changed.",
    },
  });
  await jobs.dispose();
});

test("accepted() fails with the code and message of a rejected enqueue", () => {
  expect(() =>
    accepted({
      status: "rejected",
      error: new ShiftError({ code: "CAPACITY", message: "full" }),
    }),
  ).toThrow("received rejected (CAPACITY: full).");
});

test("every handle created after disposal reports disposed at once", async () => {
  const jobs = createShift({
    namespace: "after-dispose",
    tasks: { work: task({ version: 1, run: () => {} }) },
  });

  await jobs.dispose();
  expect(jobs.task("work").job("late").get()).toEqual({
    status: "disposed",
    previous: null,
  });
  expect(jobs.job("late").get()).toEqual({
    status: "disposed",
    previous: null,
  });
  expect(jobs.query().get()).toEqual({ status: "disposed", previous: null });
  expect(
    jobs.owners.get({ key: ["account"], generation: "one" }).get(),
  ).toEqual({ status: "disposed", previous: null });
});
