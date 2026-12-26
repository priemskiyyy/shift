import { expect, test } from "vitest";
import type { DevtoolsSnapshot } from "@priemskiyyy/shift-devtools";
import { buildTimeline } from "./buildTimeline";

const snapshot: DevtoolsSnapshot = {
  queue: {
    status: "ready",
    value: {
      next: null,
      items: [
        {
          id: "job",
          task: { id: "report", version: 1 },
          state: "succeeded",
          payload: "available",
          counts: {
            execution: 1,
            failure: 0,
            interruption: 0,
            yield: 0,
            noProgress: 0,
          },
          timestamps: {
            created: 1000,
            updated: 4000,
            eligible: 1000,
            expires: null,
            settled: 4000,
          },
          effect: { outcome: "reported-complete" },
          error: null,
        },
      ],
    },
  },
  background: { status: "uninitialized" },
  diagnostics: [{ sequence: 1, code: "UNREADABLE_QUEUE_ROW", at: 2500 }],
};

test("the timeline merges job moments and diagnostics newest first", () => {
  expect(buildTimeline(snapshot).map((entry) => entry.label)).toEqual([
    "report done",
    "Shift noticed: A damaged queue record was skipped.",
    "report queued",
  ]);
});

test("a failed job says whether it was rejected or ran out of retries", () => {
  const failed: DevtoolsSnapshot = {
    ...snapshot,
    queue: {
      status: "ready",
      value: {
        next: null,
        items: [
          {
            id: "job",
            task: { id: "photo", version: 1 },
            state: "failed",
            payload: "available",
            counts: {
              execution: 1,
              failure: 1,
              interruption: 0,
              yield: 0,
              noProgress: 0,
            },
            timestamps: {
              created: 1000,
              updated: 4000,
              eligible: 1000,
              expires: null,
              settled: 4000,
            },
            effect: { outcome: "unknown" },
            error: { code: "TASK_FAILED", category: "application" },
          },
        ],
      },
    },
  };

  expect(buildTimeline(failed)[0]?.label).toBe(
    "photo failed: the server rejected it",
  );
});

test("an unloaded queue still shows diagnostics", () => {
  expect(
    buildTimeline({ ...snapshot, queue: { status: "loading" } }).map(
      (entry) => entry.id,
    ),
  ).toEqual(["diagnostic-1"]);
});

test("what the app did sits among the job moments by time", () => {
  const labels = buildTimeline(snapshot, [
    { id: "restart", at: 3000, tone: "info", label: "App restarted" },
  ]).map((entry) => entry.label);

  expect(labels).toEqual([
    "report done",
    "App restarted",
    "Shift noticed: A damaged queue record was skipped.",
    "report queued",
  ]);
});
