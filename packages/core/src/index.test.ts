import { expect, test } from "vitest";

import * as adapter from "src/adapter";
import * as api from "src/index";
import * as mock from "src/mock";
import * as testing from "src/testing";

test("each entry exports exactly its public runtime names", () => {
  expect(Object.keys(api).sort()).toEqual([
    "PermanentJobError",
    "RetryableJobError",
    "Shift",
    "ShiftError",
    "task",
  ]);
  expect(Object.keys(mock).sort()).toEqual([
    "accepted",
    "createMockQueue",
    "createMockRuntime",
    "createMockScheduler",
  ]);
  expect(Object.keys(testing).sort()).toEqual([
    "createSubmission",
    "testNetworkProvider",
    "testQueueAdapter",
  ]);
  expect(Object.keys(adapter).sort()).toEqual([
    "QueueSession",
    "SerialQueue",
    "ShiftError",
    "ValueStore",
    "controlLeaseSchema",
    "intentSchema",
    "isTerminal",
    "jobSchema",
    "namespaceSchema",
    "ownerSchema",
    "receiptSchema",
    "slotSchema",
    "toMilliseconds",
    "withinBudget",
  ]);
});
