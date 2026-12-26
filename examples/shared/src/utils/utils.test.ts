import { expect, test } from "vitest";
import { createLabRuntime } from "../runtime/createLabRuntime";
import { createStore } from "./createStore";
import { getEffectTone } from "./getEffectTone";
import { getJobTone } from "./getJobTone";
import { getProgressFraction } from "./getProgressFraction";
import { isJobActive } from "./isJobActive";
import { wait } from "./wait";

test("a store notifies subscribers once per change until they unsubscribe", () => {
  const store = createStore(1);
  const seen: number[] = [];
  const unsubscribe = store.subscribe(() => seen.push(store.get()));

  store.set(2);
  unsubscribe();
  store.set(3);
  expect(seen).toEqual([2]);
});

test("progress becomes a fraction from either reported form", () => {
  expect(getProgressFraction(null)).toBeNull();
  expect(getProgressFraction({ fraction: 0.25 })).toBe(0.25);
  expect(getProgressFraction({ completed: 1, total: 4 })).toBe(0.25);
  expect(getProgressFraction({ completed: 0, total: 0 })).toBe(1);
  expect(getProgressFraction({ message: "x" })).toBeNull();
});

test("tones and activity follow the job state", () => {
  expect(getJobTone("failed")).toBe("danger");
  expect(getJobTone("succeeded")).toBe("positive");
  expect(getEffectTone("unknown")).toBe("warning");
  expect(isJobActive("queued")).toBe(true);
  expect(isJobActive("blocked")).toBe(true);
  expect(isJobActive("running")).toBe(true);
  expect(isJobActive("succeeded")).toBe(false);
  expect(isJobActive("failed")).toBe(false);
  expect(isJobActive("cancelled")).toBe(false);
  expect(isJobActive("expired")).toBe(false);
  expect(isJobActive("quarantined")).toBe(false);
});

test("the lab clock moves wall time without touching the monotonic clock", () => {
  let wall = 1000;

  const lab = createLabRuntime({
    appState: () => "active",
    subscribeAppState: () => () => {},
    now: () => wall,
    monotonic: () => 5,
    randomUUID: () => "id",
    random: () => 0.5,
    createAbortController: () => new AbortController(),
    setTimer: () => ({ cancel: () => {} }),
    yieldToHost: () => Promise.resolve(),
  });

  lab.skip(60_000);
  wall += 10;
  expect(lab.runtime.now()).toBe(61_010);
  expect(lab.runtime.monotonic()).toBe(5);
  expect(lab.skew.get()).toBe(60_000);
});

test("waiting resolves after its delay and rejects when already aborted", async () => {
  await expect(wait(1, new AbortController().signal)).resolves.toBeUndefined();

  const aborted = new AbortController();

  aborted.abort();
  await expect(wait(1000, aborted.signal)).rejects.toThrow("aborted");
});
