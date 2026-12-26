import { expect, test } from "vitest";

import { createMockRuntime } from "src/mock/createMockRuntime";
import { Diagnostics } from "src/utils/internal/diagnostics/Diagnostics";

test("diagnostic listeners are isolated, independently removable and bounded to the latest hundred events", () => {
  const diagnostics = new Diagnostics(createMockRuntime());
  const events: string[] = [];

  const broken = diagnostics.events.subscribe(() => {
    throw new Error("Listener failed.");
  });

  const listener = (event: { code: string }) => {
    events.push(event.code);
  };

  const first = diagnostics.events.subscribe(listener);
  const second = diagnostics.events.subscribe(listener);

  diagnostics.emit("UNREADABLE_QUEUE_ROW");
  expect(events).toEqual(["UNREADABLE_QUEUE_ROW", "UNREADABLE_QUEUE_ROW"]);
  first();
  diagnostics.emit("INVALID_CHECKPOINT");
  expect(events).toEqual([
    "UNREADABLE_QUEUE_ROW",
    "UNREADABLE_QUEUE_ROW",
    "INVALID_CHECKPOINT",
  ]);
  second();
  broken();

  for (let index = 0; index < 120; index += 1) {
    diagnostics.emit("PROGRESS_UNCONFIRMED");
  }

  const snapshot = diagnostics.get();

  expect(snapshot).toHaveLength(100);
  expect(snapshot[0]?.sequence).toBe(23);
  expect(Object.isFrozen(snapshot)).toBe(true);
  expect(Object.isFrozen(snapshot[0])).toBe(true);
  expect(events).toHaveLength(3);
  diagnostics.close();
});
