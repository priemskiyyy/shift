import { expect, test } from "vitest";

import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

const configured = (namespace: string, name: string) => () =>
  createShift({
    namespace,
    tasks: { [name]: task({ run: () => {} }) },
  });

test("a namespace with a lone surrogate is refused at construction, not accepted and lost on a durable queue", () => {
  expect(configured("account-\uD83D", "work")).toThrowError(
    expect.objectContaining({ code: "INVALID_CONFIGURATION" }),
  );
});

test("a task name with a lone surrogate is refused at construction", () => {
  expect(configured("names", "sync-\uDE00")).toThrowError(
    expect.objectContaining({ code: "INVALID_CONFIGURATION" }),
  );
});

test("a namespace or a task name with a NUL character is refused at construction", () => {
  expect(configured("account\0one", "work")).toThrowError(
    expect.objectContaining({ code: "INVALID_CONFIGURATION" }),
  );
  expect(configured("names", "sync\0")).toThrowError(
    expect.objectContaining({ code: "INVALID_CONFIGURATION" }),
  );
});

test("names of 200 characters including astral pairs are still accepted", () => {
  expect(configured("😀".repeat(100), "work")).not.toThrow();
});
