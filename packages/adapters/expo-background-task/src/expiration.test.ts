import type { RunReport, SchedulerHost } from "@priemskiyyy/shift";
import type { QueueAdapter } from "@priemskiyyy/shift/adapter";
import { Shift, task } from "@priemskiyyy/shift";
import { createMockQueue, createMockRuntime } from "@priemskiyyy/shift/mock";
import { expect, test } from "vitest";

import type { ExpoBackgroundTaskOptions } from "src/types/ExpoBackgroundTaskOptions";
import { expoBackgroundTask } from "src/expoBackgroundTask";
import { createFakeExpoBackgroundTask } from "src/fakeExpoBackgroundTask.fixture";

const NAME = "wake";

type Observed = {
  version: 57 | 58;
  platform: ExpoBackgroundTaskOptions["platform"];
  expiration: "native" | "soft-only";
};

const OBSERVED: Observed[] = [
  { version: 58, platform: "ios", expiration: "native" },
  { version: 57, platform: "ios", expiration: "soft-only" },
  { version: 58, platform: "android", expiration: "soft-only" },
  { version: 57, platform: "android", expiration: "soft-only" },
];

const createHost = (handle: SchedulerHost["handle"]): SchedulerHost => ({
  registration: { id: "test" },
  runtime: createMockRuntime(),
  diagnostic: () => {},
  handle,
});

const wakeUp = (fake: ReturnType<typeof createFakeExpoBackgroundTask>) =>
  fake.callbacks.get(NAME)?.({
    error: null,
    executionInfo: { eventId: "one", taskName: NAME },
  });

/** One app whose only job runs until `finish`, with a storage that can be held while it settles. */
const createApp = async (version: 57 | 58) => {
  const fake = createFakeExpoBackgroundTask(version);
  const runtime = createMockRuntime();
  const storage = createMockQueue();
  const seen: string[] = [];
  let held = Promise.resolve();

  let release = () => {};

  let finish = () => {};

  let started = 0;

  const queue: QueueAdapter = {
    ...storage,
    open: async (request) => {
      const session = await storage.open(request);
      const { settle } = session;

      session.settle = async (command) => {
        await held;

        const result = await settle(command);

        seen.push(`stored ${command.outcome.status}`);

        return result;
      };

      return session;
    },
  };

  const jobs = new Shift({
    namespace: `expiration-${runtime.randomUUID()}`,
    runtime,
    queue,
    scheduler: expoBackgroundTask({
      ...fake,
      registration: { id: NAME },
      platform: "ios",
    }),
    tasks: {
      // It ignores its signal: what ends its run is the queue and not its good manners.
      upload: task({
        run: (_input, context) => {
          started += 1;
          context.signal.addEventListener("abort", () => seen.push("aborted"));

          return new Promise<void>((resolve) => {
            finish = resolve;
          });
        },
      }),
    },
  });

  jobs.background.define();
  await jobs.background.enable();

  const answer = await jobs.task("upload").enqueue();

  if (answer.status !== "accepted") {
    throw new Error("The job was not accepted.");
  }

  const { job } = answer;

  return {
    fake,
    runtime,
    jobs,
    seen,
    started: () => started,
    finish: () => finish(),
    hold: () => {
      held = new Promise((resolve) => {
        release = resolve;
      });
    },
    release: () => release(),
    wake: async () => {
      const code = await wakeUp(fake);

      seen.push(`ended ${code}`);
    },
    read: async () => {
      const snapshot = await job.read();

      if (snapshot.status !== "ready") {
        return null;
      }

      return snapshot.value;
    },
  };
};

test.each(OBSERVED)(
  "SDK $version on $platform reports $expiration",
  async ({ version, platform, expiration }) => {
    const fake = createFakeExpoBackgroundTask(version);

    const definition = expoBackgroundTask({
      ...fake,
      registration: { id: NAME },
      platform,
    }).define(createHost(() => new Promise(() => {})));

    expect(await definition.inspect()).toMatchObject({ expiration });
    fake.setAvailability(false);
    expect(await definition.inspect()).toMatchObject({ expiration });
  },
);

test("an app without the version of the native core, or without the listener, claims no native expiration", async () => {
  const silent = createFakeExpoBackgroundTask(58);

  const inspect = (fake: typeof silent) =>
    expoBackgroundTask({
      ...fake,
      registration: { id: NAME },
      platform: "ios",
    })
      .define(createHost(() => new Promise(() => {})))
      .inspect();

  delete silent.sdk.addExpirationListener;
  expect(await inspect(silent)).toMatchObject({ expiration: "soft-only" });

  const unnamed = createFakeExpoBackgroundTask(58);

  Object.assign(globalThis, { expo: {} });
  expect(await inspect(unnamed)).toMatchObject({ expiration: "soft-only" });

  const absent = createFakeExpoBackgroundTask(58);

  Reflect.deleteProperty(globalThis, "expo");
  expect(await inspect(absent)).toMatchObject({ expiration: "soft-only" });
});

test("a listener that could not be installed is no longer reported as native", async () => {
  const fake = createFakeExpoBackgroundTask(58);

  fake.sdk.addExpirationListener = () => {
    throw new Error("No expiration support.");
  };

  const definition = expoBackgroundTask({
    ...fake,
    registration: { id: NAME },
    platform: "ios",
  }).define(
    createHost(() => Promise.reject(new Error("Nothing was serviced."))),
  );

  await wakeUp(fake);
  expect(await definition.inspect()).toMatchObject({ expiration: "soft-only" });
});

test("an expiration aborts the handler, stores the interruption and only then ends the callback, once", async () => {
  const app = await createApp(58);
  const wake = app.wake();

  await app.runtime.flush();
  app.hold();
  app.fake.expire();
  expect(app.seen).toEqual(["aborted"]);
  await app.runtime.flush();
  app.fake.expire();
  await app.runtime.flush();
  expect(app.seen).toEqual(["aborted"]);
  app.release();
  await wake;
  expect(app.seen).toEqual(["aborted", "stored interrupted", "ended 1"]);
  expect(await app.read()).toMatchObject({
    state: "queued",
    counts: { interruption: 1, failure: 0 },
  });
  expect(app.fake.listening()).toBe(false);
  expect(app.runtime.pendingTimers()).toBe(0);
  await app.runtime.advance(60_000);
  expect(app.seen).toHaveLength(3);
  await app.jobs.dispose();
});

test("a handler that ignores an expiration is not started again before it is done", async () => {
  const app = await createApp(58);
  const first = app.wake();

  await app.runtime.flush();
  app.fake.expire();
  await first;

  // The process lives on, so the next wake and the open app find the job queued while its old run still goes.
  await app.runtime.advance(5000);
  expect(await app.read()).toMatchObject({ state: "queued" });

  const second = app.wake();

  await app.jobs.start();
  await app.runtime.advance(5000);
  expect(app.started()).toBe(1);
  await second;

  app.finish();
  await app.runtime.advance(5000);
  expect(app.started()).toBe(2);
  app.finish();
  await app.runtime.advance(1000);
  expect(await app.read()).toMatchObject({ state: "succeeded" });
  await app.jobs.dispose();
});

test("a storage that never answers holds an expired callback for two seconds only", async () => {
  const app = await createApp(58);
  const wake = app.wake();

  await app.runtime.flush();
  app.hold();
  app.fake.expire();
  await app.runtime.advance(1999);
  expect(app.seen).toEqual(["aborted"]);
  await app.runtime.advance(1);
  await wake;
  expect(app.seen).toEqual(["aborted", "ended 1"]);
  app.release();
  await app.jobs.dispose();
});

test("an expiration bounds a host that never answers, and releases its listener", async () => {
  const fake = createFakeExpoBackgroundTask(58);
  const host = createHost(() => new Promise<RunReport>(() => {}));
  const runtime = createMockRuntime();

  const definition = expoBackgroundTask({
    ...fake,
    registration: { id: NAME },
    platform: "ios",
  }).define({ ...host, runtime });

  const pending = wakeUp(fake);

  await runtime.flush();
  fake.expire();
  await runtime.advance(2000);
  expect(await pending).toBe(1);
  expect(fake.listening()).toBe(false);
  expect(runtime.pendingTimers()).toBe(0);
  definition.dispose();
});

test("SDK 57 hears no expiration, so the budget interrupts the run", async () => {
  const app = await createApp(57);
  const wake = app.wake();

  await app.runtime.flush();
  app.fake.expire();
  await app.runtime.advance(18_999);
  expect(app.seen).toEqual([]);
  await app.runtime.advance(1);
  await wake;
  expect(app.seen).toEqual(["aborted", "stored interrupted", "ended 1"]);
  await app.jobs.dispose();
});
