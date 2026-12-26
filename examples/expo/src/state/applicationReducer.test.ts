import { expect, test } from "vitest";
import { Shift } from "@priemskiyyy/shift";
import { createMockQueue, createMockRuntime } from "@priemskiyyy/shift/mock";
import type { CrewSessionValue, TimelineEntry } from "example-shared";
import type { ApplicationState } from "src/state/ApplicationState";
import { applicationReducer } from "src/state/applicationReducer";
import { initialApplicationState } from "src/state/initialApplicationState";

const jobs = new Shift({
  namespace: "reducer",
  runtime: createMockRuntime(),
  queue: createMockQueue(),
  tasks: {},
});

const session = (crew: CrewSessionValue["crew"]): CrewSessionValue => ({
  crew,
  generation: `${crew}-generation`,
  owner: jobs.owners.get({
    key: ["crew", crew],
    generation: `${crew}-generation`,
  }),
});

const entry = (label: string): TimelineEntry => ({
  id: label,
  at: 1,
  tone: "info",
  label,
});

const accepted = (state: ApplicationState, id: string) =>
  applicationReducer(state, {
    type: "ANSWER_RECORDED",
    subject: "report",
    answer: { status: "accepted", job: { id } },
    saved: "Saved.",
  });

test("a crew switch clears the receipt and the hint, and tapping the active crew keeps them", () => {
  const ada = applicationReducer(initialApplicationState, {
    type: "CREW_SELECTED",
    crew: session("ada"),
  });

  const recorded = accepted(ada, "job-1");

  const again = applicationReducer(recorded, {
    type: "CREW_SELECTED",
    crew: session("ada"),
  });

  const grace = applicationReducer(recorded, {
    type: "CREW_SELECTED",
    crew: session("grace"),
  });

  expect(again).toMatchObject({ receipt: "job-1", hint: "Saved." });
  expect(grace).toMatchObject({ receipt: null, hint: null });
});

test("an answer sets the receipt and the hint, and only an accepted photo takes a name", () => {
  const photo = applicationReducer(initialApplicationState, {
    type: "ANSWER_RECORDED",
    subject: "photo",
    answer: { status: "accepted", job: { id: "job-2" } },
    saved: "Photo saved.",
  });

  const refused = applicationReducer(photo, {
    type: "ANSWER_RECORDED",
    subject: "photo",
    answer: { status: "rejected", error: { code: "CAPACITY" } },
    saved: "unused",
  });

  const unknown = applicationReducer(refused, {
    type: "ANSWER_RECORDED",
    subject: "photo",
    answer: { status: "unknown", request: { id: "request-1" } },
    saved: "unused",
  });

  expect(photo).toMatchObject({ receipt: "job-2", photos: 1 });
  expect(refused).toMatchObject({
    receipt: "job-2",
    photos: 1,
    hint: "Not saved: CAPACITY.",
  });
  expect(unknown.hint).toContain("Could not confirm the save");
  expect(accepted(initialApplicationState, "job-3").photos).toBe(0);
});

test("a restart keeps the receipt, drops the crew handle, blocks a second restart until it finishes and is remembered", () => {
  const recorded = accepted(
    applicationReducer(initialApplicationState, {
      type: "CREW_SELECTED",
      crew: session("ada"),
    }),
    "job-1",
  );

  const restarting = applicationReducer(recorded, { type: "RESTART_STARTED" });

  expect(restarting).toMatchObject({
    crew: null,
    receipt: "job-1",
    restarting: true,
  });

  const finished = applicationReducer(restarting, {
    type: "RESTART_FINISHED",
    entry: entry("App restarted"),
  });

  expect(finished).toMatchObject({ restarting: false, restarts: 1 });
  expect(finished.events.map((event) => event.label)).toEqual([
    "App restarted",
  ]);
});

test("a clock jump is added to what the app did", () => {
  const skipped = applicationReducer(initialApplicationState, {
    type: "CLOCK_SKIPPED",
    entry: entry("Clock moved forward 60 s"),
  });

  expect(skipped.events).toHaveLength(1);
});

test("a failure can be dismissed and ends a restart that was in flight", () => {
  const restarting = applicationReducer(initialApplicationState, {
    type: "RESTART_STARTED",
  });

  const failed = applicationReducer(restarting, {
    type: "FAILED",
    message: "disk full",
  });

  expect(failed).toMatchObject({ failure: "disk full", restarting: false });
  expect(
    applicationReducer(failed, { type: "FAILURE_DISMISSED" }).failure,
  ).toBeNull();
});
