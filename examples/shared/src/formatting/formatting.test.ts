import { expect, test } from "vitest";
import { describeBlocker } from "./describeBlocker";
import { describeDiagnostic } from "./describeDiagnostic";
import { describeEffect } from "./describeEffect";
import { describeJob } from "./describeJob";
import { describeOwner } from "./describeOwner";
import { describeRequest } from "./describeRequest";
import { formatEffect } from "./formatEffect";
import { formatJobState } from "./formatJobState";
import { formatProgress } from "./formatProgress";
import { formatRunReport } from "./formatRunReport";

test("progress is read the way a person would say it", () => {
  expect(formatProgress(null)).toBeNull();
  expect(formatProgress({ completed: 3, total: 6, unit: "pages" })).toBe(
    "3 of 6 pages",
  );
  expect(formatProgress({ completed: 3, total: 6 })).toBe("3 of 6 steps");
  expect(formatProgress({ fraction: 0.456 })).toBe("46%");
  expect(formatProgress({ message: "Uploading" })).toBe("Uploading");
});

test("every blocker explains itself in plain words", () => {
  expect(
    describeBlocker({
      kind: "network",
      required: "online",
      verification: "preflight-required",
    }),
  ).toBe("Waiting for the network to be online.");
  expect(describeBlocker({ kind: "capacity", scope: "namespace" })).toContain(
    "namespace",
  );
  expect(describeBlocker({ kind: "owner", reason: "revoked" })).toContain(
    "revoked",
  );
  expect(describeBlocker({ kind: "scheduler", reason: "disabled" })).toContain(
    "Background",
  );
});

test("states, effects and diagnostics have human labels", () => {
  expect(formatJobState("blocked")).toBe("Waiting");
  expect(formatEffect("unknown")).toBe("Not confirmed");
  expect(describeDiagnostic("UNREADABLE_QUEUE_ROW")).toContain("skipped");
});

test("a run report says how many jobs started and how they ended", () => {
  const report = {
    started: 3,
    succeeded: 1,
    failed: 1,
    yielded: 1,
    deferred: 0,
    interrupted: 0,
    quarantined: 0,
    stale: 0,
    infrastructure: 0,
    remaining: 0,
  };

  expect(formatRunReport({ ...report, started: 0 })).toBe(
    "Nothing was ready to run.",
  );
  expect(formatRunReport(report)).toBe(
    "Started 3: 1 succeeded, 1 failed, 1 paused.",
  );
});

const counts = {
  execution: 1,
  failure: 0,
  interruption: 0,
  yield: 0,
  noProgress: 0,
};

test("a job says in one sentence what it is doing and why", () => {
  const job = { counts, progress: null };

  expect(describeJob({ ...job, state: "queued" })).toBe(
    "Saved on this device. Waiting for its turn.",
  );
  expect(
    describeJob({
      ...job,
      state: "queued",
      counts: { ...counts, interruption: 1 },
    }),
  ).toContain("Resuming");
  expect(
    describeJob({ ...job, state: "queued", counts: { ...counts, failure: 2 } }),
  ).toBe("Retrying soon.");
  expect(
    describeJob({
      counts,
      state: "running",
      progress: { completed: 3, total: 6, unit: "pages" },
    }),
  ).toBe("Running: 3 of 6 pages sent.");
  expect(describeJob({ ...job, state: "succeeded" })).toBe(
    "Done. The server confirmed it.",
  );
});

test("a failed job says whether the server rejected it or its retries ran out", () => {
  const job = { progress: null, state: "failed" } satisfies {
    progress: null;
    state: "failed";
  };

  const rejected = { ...job, counts: { ...counts, failure: 1 } };

  expect(describeJob(rejected)).toContain("the server rejected it");
  expect(describeJob(rejected)).toContain("never retries");
  // A 503 and then a 422 is two failures, but the rejection still ended it early.
  expect(describeJob({ ...job, counts: { ...counts, failure: 2 } })).toContain(
    "the server rejected it",
  );
  expect(describeJob({ ...job, counts: { ...counts, failure: 5 } })).toBe(
    "Stopped: retries ran out.",
  );
});

test("a cancelled job says when its crew session ended", () => {
  const job = { counts, progress: null, state: "cancelled" } satisfies {
    counts: typeof counts;
    progress: null;
    state: "cancelled";
  };

  expect(describeJob({ ...job, reason: "owner-revoked" })).toBe(
    "Cancelled: the crew session ended.",
  );
  expect(describeJob({ ...job, reason: "user-request" })).toBe("Cancelled.");
});

test("a request and an effect are described in plain words", () => {
  expect(describeRequest({ subject: "Page 3", outcome: "duplicate" })).toBe(
    "Page 3 sent again: ignored as a duplicate",
  );
  expect(describeEffect("reported-complete")).toBe(
    "Yes: the server confirmed it.",
  );
});

test("a job names its crew owner", () => {
  expect(describeOwner({ key: ["crew", "grace"], generation: "g" })).toBe(
    "Grace",
  );
  expect(describeOwner({ key: ["team", "x"], generation: "g" })).toBeNull();
  expect(describeOwner(null)).toBeNull();
});
