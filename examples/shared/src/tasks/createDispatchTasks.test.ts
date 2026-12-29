import { expect, test } from "vitest";
import { Reach } from "@priemskiyyy/reach";
import { createMockNetwork, observed } from "@priemskiyyy/reach/mock";
import { Shift } from "@priemskiyyy/shift";
import {
  accepted,
  createMockQueue,
  createMockRuntime,
} from "@priemskiyyy/shift/mock";
import { createFieldApi } from "../backend/createFieldApi";
import { createDispatchTasks } from "./createDispatchTasks";

const { adapter } = createMockNetwork({
  initial: {
    connection: { status: observed("connected") },
    internet: { status: observed("online") },
  },
});

const network = new Reach({ adapter });

const createFixture = async () => {
  const api = createFieldApi({ latency: 0 });
  const runtime = createMockRuntime();

  const jobs = new Shift({
    namespace: "dispatch-test",
    runtime,
    queue: createMockQueue(),
    tasks: createDispatchTasks(api),
    network,
  });

  const owner = await jobs.owners.activate({
    key: ["crew", "ada"],
    generation: "one",
  });

  return { api, runtime, jobs, owner };
};

const outcomes = (api: ReturnType<typeof createFieldApi>) =>
  api.log.get().map((entry) => entry.outcome);

test("a report submits every page once and reports its progress", async () => {
  const { api, jobs, owner } = await createFixture();

  const report = accepted(
    await jobs.task("report").enqueue({ pages: 3 }, { owner }),
  );

  expect((await jobs.run()).succeeded).toBe(1);
  expect(outcomes(api)).toEqual(["applied", "applied", "applied"]);
  expect(await report.read()).toMatchObject({
    value: {
      state: "succeeded",
      output: { pages: 3 },
      checkpoint: { completed: 3 },
    },
  });
  await jobs.dispose();
});

test("a failed request retries after its backoff and still applies each page once", async () => {
  const { api, runtime, jobs, owner } = await createFixture();

  api.lab.set({ ...api.lab.get(), failNext: true });

  const report = accepted(
    await jobs.task("report").enqueue({ pages: 2 }, { owner }),
  );

  expect((await jobs.run()).failed).toBe(1);
  await runtime.advance(2001);
  expect((await jobs.run()).succeeded).toBe(1);
  expect(outcomes(api)).toEqual(["unavailable", "applied", "applied"]);
  expect(await report.read()).toMatchObject({ value: { state: "succeeded" } });
  await jobs.dispose();
});

test("a rejected request is a permanent failure that never retries", async () => {
  const { api, runtime, jobs, owner } = await createFixture();

  api.lab.set({ ...api.lab.get(), rejectNext: true });

  const photo = accepted(
    await jobs.task("photo").enqueue({ name: "roof" }, { owner }),
  );

  await jobs.run();
  await runtime.advance(60_000);
  expect((await jobs.run()).started).toBe(0);
  expect(outcomes(api)).toEqual(["rejected"]);
  expect(await photo.read()).toMatchObject({
    value: { state: "failed", counts: { failure: 1 } },
  });
  await jobs.dispose();
});

test("a lost answer is retried with the same effect key and applies exactly once", async () => {
  const { api, runtime, jobs, owner } = await createFixture();

  api.lab.set({ ...api.lab.get(), loseAnswerNext: true });

  const photo = accepted(
    await jobs.task("photo").enqueue({ name: "roof" }, { owner }),
  );

  await jobs.run();
  await runtime.advance(2001);
  await jobs.run();
  expect(outcomes(api)).toEqual(["answer-lost", "duplicate"]);
  expect(await photo.read()).toMatchObject({
    value: { state: "succeeded", effect: { outcome: "reported-complete" } },
  });
  await jobs.dispose();
});

test("a restart mid-job resumes after the last checkpoint and the server applies every page once", async () => {
  const api = createFieldApi({ latency: 0 });
  const runtime = createMockRuntime();
  const queue = createMockQueue();

  // Page 3 never answers, so the first app is "killed" with two pages saved and a request in flight.
  let requested: () => void = () => {};

  const reachedPageThree = new Promise<void>(
    (resolve) => (requested = resolve),
  );

  const hanging = {
    ...api,
    submitPage: (request: Parameters<typeof api.submitPage>[0]) => {
      if (request.page !== 3) {
        return api.submitPage(request);
      }

      requested();

      return new Promise<void>((_, reject) =>
        request.signal.addEventListener("abort", () =>
          reject(new Error("The request was aborted.")),
        ),
      );
    },
  };

  const first = new Shift({
    namespace: "restart",
    runtime,
    queue,
    tasks: createDispatchTasks(hanging),
    network,
  });

  const owner = await first.owners.activate({
    key: ["crew", "ada"],
    generation: "one",
  });

  const report = accepted(
    await first.task("report").enqueue({ pages: 6 }, { owner }),
  );

  const interrupted = first.run();

  await reachedPageThree;
  await first.dispose();
  await interrupted;

  // An interrupted job waits one second before it is eligible again, so a crash loop cannot spin.
  await runtime.advance(1001);

  const second = new Shift({
    namespace: "restart",
    runtime,
    queue,
    tasks: createDispatchTasks(api),
    network,
  });

  expect((await second.run()).succeeded).toBe(1);
  expect(outcomes(api)).toEqual([
    "applied",
    "applied",
    "applied",
    "applied",
    "applied",
    "applied",
  ]);
  expect(await second.job(report.id).read()).toMatchObject({
    value: { state: "succeeded", counts: { interruption: 1 } },
  });
  await second.dispose();
});
