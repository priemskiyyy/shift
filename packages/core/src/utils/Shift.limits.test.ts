import { expect, test } from "vitest";
import { z } from "zod";

import { accepted } from "src/mock/accepted";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

const create = () =>
  createShift({
    namespace: "limits",
    tasks: {
      text: task({ input: z.string(), run: () => {} }),
      tree: task({ input: z.json(), run: () => {} }),
    },
  });

const nested = (depth: number, wrap: "array" | "object") => {
  let value: z.infer<ReturnType<typeof z.json>> = 1;

  for (let level = 0; level < depth; level += 1) {
    value = wrap === "array" ? [value] : { child: value };
  }

  return value;
};

test("an input of exactly 64 KiB of encoded JSON is accepted and one byte more is rejected", async () => {
  const jobs = create();

  try {
    // Two quotes plus the characters: 65,536 bytes once encoded.
    const fits = await jobs.task("text").enqueue("a".repeat(65_534));
    const over = await jobs.task("text").enqueue("a".repeat(65_535));
    const multibyte = await jobs.task("text").enqueue("é".repeat(32_768));

    expect((await accepted(fits).read()).status).toBe("ready");
    expect(over).toMatchObject({
      status: "rejected",
      error: { code: "VALIDATION" },
    });
    expect(multibyte).toMatchObject({
      status: "rejected",
      error: { code: "VALIDATION" },
    });
  } finally {
    await jobs.dispose();
  }
});

test("input nested 32 levels deep is accepted and 33 levels is rejected before validation", async () => {
  const jobs = create();

  try {
    const wraps: Array<"array" | "object"> = ["array", "object"];

    for (const wrap of wraps) {
      expect((await jobs.task("tree").enqueue(nested(32, wrap))).status).toBe(
        "accepted",
      );
      expect(await jobs.task("tree").enqueue(nested(33, wrap))).toMatchObject({
        status: "rejected",
        error: {
          code: "VALIDATION",
          message: expect.stringContaining("nested too deeply"),
        },
      });
    }
  } finally {
    await jobs.dispose();
  }
});

test("a huge array, string or key is refused while walking, before it is copied or encoded", async () => {
  const jobs = create();
  const walking = "Expected bounded plain JSON data, but the value";

  try {
    expect(
      await jobs.task("tree").enqueue(Array.from({ length: 70_000 }, () => 0)),
    ).toMatchObject({
      status: "rejected",
      error: { message: `${walking} is past the size limit.` },
    });
    expect(await jobs.task("tree").enqueue("x".repeat(70_000))).toMatchObject({
      status: "rejected",
      error: { message: `${walking} is past the size limit.` },
    });
    expect(
      await jobs.task("tree").enqueue({ ["k".repeat(70_000)]: 1 }),
    ).toMatchObject({
      status: "rejected",
      error: { message: expect.stringContaining("past the size limit") },
    });
  } finally {
    await jobs.dispose();
  }
});

test("the documented option bounds hold at their edges", async () => {
  const make = (limits: { concurrency?: number; capacity?: number }) =>
    createShift({
      namespace: "bounds",
      limits,
      tasks: { work: task({ run: () => {} }) },
    });

  for (const limits of [
    { concurrency: 0 },
    { concurrency: 101 },
    { capacity: 1_000_001 },
  ]) {
    expect(() => make(limits)).toThrow(
      expect.objectContaining({ code: "INVALID_CONFIGURATION" }),
    );
  }

  const jobs = make({ concurrency: 100, capacity: 1_000_000 });

  try {
    for (let index = 0; index < 51; index += 1) {
      accepted(await jobs.task("work").enqueue());
    }

    expect(() => jobs.query({ limit: 201 })).toThrow(
      expect.objectContaining({ code: "VALIDATION" }),
    );
    expect(await jobs.query({ limit: 200 }).read()).toMatchObject({
      value: { next: null },
    });

    const page = await jobs.query().read();

    expect(page.status === "ready" && page.value.items.length).toBe(50);
    await expect(jobs.prune({ before: 0, limit: 201 })).rejects.toMatchObject({
      code: "VALIDATION",
    });

    // A one-part key encodes as "v1:" plus 12 characters of escaped brackets and quotes.
    expect(
      (
        await jobs.task("work").enqueue({
          dedupe: { key: ["k".repeat(1009)], mode: "join-pending" },
        })
      ).status,
    ).toBe("accepted");
    expect(
      await jobs.task("work").enqueue({
        dedupe: { key: ["k".repeat(1010)], mode: "join-pending" },
      }),
    ).toMatchObject({ status: "rejected", error: { code: "VALIDATION" } });
  } finally {
    await jobs.dispose();
  }
});

test("a progress report outside the documented bounds is dropped with a diagnostic and never fails the job", async () => {
  const jobs = createShift({
    namespace: "progress-bounds",
    tasks: {
      work: task({
        run: (_input, context) => {
          for (const progress of [
            { completed: 2, total: 1 },
            { fraction: 1.5 },
            { unit: "u".repeat(65) },
          ]) {
            context.reportProgress(progress);
          }

          context.reportProgress({
            completed: 1,
            total: 1,
            unit: "u".repeat(64),
          });
        },
      }),
    },
  });

  try {
    accepted(await jobs.task("work").enqueue());
    expect((await jobs.run()).succeeded).toBe(1);
    expect(jobs.diagnostics.get().map((event) => event.code)).toEqual([
      "PROGRESS_UNCONFIRMED",
      "PROGRESS_UNCONFIRMED",
      "PROGRESS_UNCONFIRMED",
    ]);
  } finally {
    await jobs.dispose();
  }
});
