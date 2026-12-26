import { expect, test } from "vitest";
import { createFieldApi } from "./createFieldApi";

const request = (key: string) => ({
  key,
  signal: new AbortController().signal,
});

const outcomes = (api: ReturnType<typeof createFieldApi>) =>
  api.log.get().map((entry) => entry.outcome);

test("a repeated effect key is applied once and reported as a duplicate", async () => {
  const api = createFieldApi({ latency: 0 });

  await api.submitPage({ ...request("report:1"), page: 1 });
  await api.submitPage({ ...request("report:1"), page: 1 });
  expect(outcomes(api)).toEqual(["applied", "duplicate"]);
});

test("each lab switch breaks exactly one request and then heals", async () => {
  const api = createFieldApi({ latency: 0 });

  api.lab.set({ ...api.lab.get(), failNext: true });
  await expect(
    api.uploadPhoto({ ...request("a"), name: "a" }),
  ).rejects.toMatchObject({
    status: 503,
  });
  api.lab.set({ ...api.lab.get(), rejectNext: true });
  await expect(
    api.uploadPhoto({ ...request("b"), name: "b" }),
  ).rejects.toMatchObject({
    status: 422,
  });
  await api.uploadPhoto({ ...request("c"), name: "c" });
  expect(outcomes(api)).toEqual(["unavailable", "rejected", "applied"]);
});

test("a server that is down answers 503 to every request until the lab restores it", async () => {
  const api = createFieldApi({ latency: 0 });

  api.lab.set({ ...api.lab.get(), serverDown: true });
  await expect(
    api.uploadPhoto({ ...request("a"), name: "a" }),
  ).rejects.toMatchObject({ status: 503 });
  await expect(
    api.uploadPhoto({ ...request("a"), name: "a" }),
  ).rejects.toMatchObject({ status: 503 });
  expect(outcomes(api)).toEqual(["unavailable", "unavailable"]);
  api.lab.set({ ...api.lab.get(), serverDown: false });
  await api.uploadPhoto({ ...request("a"), name: "a" });
  expect(outcomes(api)).toEqual(["unavailable", "unavailable", "applied"]);
});

test("reset switches every fault off and keeps the log", async () => {
  const api = createFieldApi({ latency: 0 });

  await api.uploadPhoto({ ...request("a"), name: "a" });
  api.lab.set({ ...api.lab.get(), serverDown: true, offline: true });
  api.reset();
  expect(Object.values(api.lab.get())).toEqual([
    false,
    false,
    false,
    false,
    false,
  ]);
  expect(outcomes(api)).toEqual(["applied"]);
});

test("the log says what was sent", async () => {
  const api = createFieldApi({ latency: 0 });

  await api.submitPage({ ...request("report:1"), page: 3 });
  await api.uploadPhoto({ ...request("photo"), name: "roof-1" });
  expect(api.log.get().map((entry) => entry.subject)).toEqual([
    "Page 3",
    "Photo roof-1",
  ]);
});

test("a request aborted while waiting rejects without touching the server", async () => {
  const api = createFieldApi({ latency: 50 });
  const controller = new AbortController();

  const pending = api.uploadPhoto({
    key: "a",
    name: "a",
    signal: controller.signal,
  });

  controller.abort();
  await expect(pending).rejects.toThrow("aborted");
  expect(api.log.get()).toEqual([]);
});
