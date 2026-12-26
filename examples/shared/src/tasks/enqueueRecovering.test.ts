import { expect, test } from "vitest";
import { ShiftError } from "@priemskiyyy/shift";
import type { EnqueueResult, TaskDefinition } from "@priemskiyyy/shift";
import { enqueueRecovering } from "./enqueueRecovering";

const unknown: EnqueueResult<TaskDefinition> = {
  status: "unknown",
  request: { id: "request-1" },
};

const rejected: EnqueueResult<TaskDefinition> = {
  status: "rejected",
  error: new ShiftError({ code: "CAPACITY", message: "The queue is full." }),
};

test("an answer that is known is returned as it is", async () => {
  const recoveries: Array<{ request?: { id: string } }> = [];

  const result = await enqueueRecovering(async (recovery) => {
    recoveries.push(recovery);

    return rejected;
  });

  expect(result).toBe(rejected);
  expect(recoveries).toEqual([{}]);
});

test("an unknown answer is asked again once with the same request ID", async () => {
  const recoveries: Array<{ request?: { id: string } }> = [];

  const result = await enqueueRecovering(async (recovery) => {
    recoveries.push(recovery);

    if (recovery.request === undefined) {
      return unknown;
    }

    return rejected;
  });

  expect(result).toBe(rejected);
  expect(recoveries).toEqual([{}, { request: { id: "request-1" } }]);
});
