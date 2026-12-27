import type { SchedulerHost, RunReport } from "@priemskiyyy/shift";
import { Shift } from "@priemskiyyy/shift";
import { createMockQueue, createMockRuntime } from "@priemskiyyy/shift/mock";
import { expect, test } from "vitest";

import { expoBackgroundTask } from "src/expoBackgroundTask";
import { createFakeExpoBackgroundTask } from "src/fakeExpoBackgroundTask.fixture";

const report: RunReport = {
  started: 0,
  succeeded: 0,
  failed: 1,
  yielded: 0,
  deferred: 0,
  interrupted: 0,
  quarantined: 0,
  stale: 0,
  infrastructure: 0,
  remaining: 0,
};

test("callback definition is global, registration is inspected, and task failure still services the opportunity", async () => {
  const fake = createFakeExpoBackgroundTask();
  const runtime = createMockRuntime();

  const adapter = expoBackgroundTask({
    ...fake,
    registration: { id: "native" },
    platform: "ios",
  });

  const host: SchedulerHost = {
    registration: { id: "test" },
    runtime,
    diagnostic: () => {},
    handle: async () => report,
  };

  const definition = adapter.define(host);

  expect(fake.counts()).toEqual({ registrations: 0, removals: 0 });
  expect(() => adapter.define(host)).toThrow("live Shift host");
  expect(
    await definition.reconcile({
      enabled: true,
      adapter: adapter.kind,
      revision: 1,
      signature: adapter.signature,
    }),
  ).toMatchObject({ registered: true, interval: 900_000 });
  await definition.reconcile({
    enabled: true,
    adapter: adapter.kind,
    revision: 1,
    signature: adapter.signature,
  });
  expect(fake.counts().registrations).toBe(1);
  expect(
    await fake.callbacks.get("native")?.({
      error: null,
      executionInfo: { eventId: "one", taskName: "native" },
    }),
  ).toBe(1);
  expect(fake.listening()).toBe(false);
  // Expo 57 never emits the iOS expiration event, so the adapter claims no native expiry.
  expect(await definition.inspect()).toMatchObject({
    expiration: "soft-only",
  });
  fake.setInterval(60);
  await definition.reconcile({
    enabled: true,
    adapter: adapter.kind,
    revision: 2,
    signature: adapter.signature,
  });
  expect(fake.counts()).toEqual({ registrations: 2, removals: 1 });
  expect(await definition.inspect()).toMatchObject({ interval: 900_000 });
  await definition.reconcile({
    enabled: false,
    adapter: adapter.kind,
    revision: 3,
    signature: adapter.signature,
  });
  expect(fake.registered()).toBe(false);
  definition.dispose();
  expect(
    await fake.callbacks.get("native")?.({
      error: null,
      executionInfo: { eventId: "stale", taskName: "native" },
    }),
  ).toBe(1);

  const replacement = adapter.define(host);

  replacement.dispose();
});

test("expiration bounds a noncooperative native host and releases its listener", async () => {
  const fake = createFakeExpoBackgroundTask();
  const runtime = createMockRuntime();

  const adapter = expoBackgroundTask({
    ...fake,
    registration: { id: "expire" },
    platform: "ios",
  });

  const definition = adapter.define({
    registration: { id: "test" },
    runtime,
    diagnostic: () => {},
    handle: async () => new Promise<RunReport>(() => {}),
  });

  const pending = fake.callbacks.get("expire")?.({
    error: null,
    executionInfo: { eventId: "one", taskName: "expire" },
  });

  await runtime.flush();
  fake.expire();
  expect(await pending).toBe(1);
  expect(fake.listening()).toBe(false);
  expect(runtime.pendingTimers()).toBe(0);
  definition.dispose();
});

test("unavailable and restricted native providers report facts without optimistic registration", async () => {
  const fake = createFakeExpoBackgroundTask();
  const runtime = createMockRuntime();

  const adapter = expoBackgroundTask({
    ...fake,
    registration: { id: "restricted" },
    platform: "android",
  });

  const definition = adapter.define({
    registration: { id: "test" },
    runtime,
    diagnostic: () => {},
    handle: async () => {
      throw new Error("infrastructure");
    },
  });

  fake.setAvailability(false);
  expect(
    await definition.reconcile({
      enabled: true,
      adapter: adapter.kind,
      revision: 1,
      signature: adapter.signature,
    }),
  ).toMatchObject({ availability: "unavailable", registered: "unknown" });
  fake.setAvailability(true);
  fake.setStatus(1);
  expect(
    await definition.reconcile({
      enabled: true,
      adapter: adapter.kind,
      revision: 1,
      signature: adapter.signature,
    }),
  ).toMatchObject({ availability: "restricted", registered: false });
  expect(fake.counts().registrations).toBe(0);
  definition.dispose();
});

test("unowned native task names and unsupported configuration are rejected", () => {
  const fake = createFakeExpoBackgroundTask();

  const invalid = expect.objectContaining({ code: "INVALID_CONFIGURATION" });

  expect(() =>
    expoBackgroundTask({ ...fake, registration: { id: "" }, platform: "ios" }),
  ).toThrow(invalid);
  expect(() =>
    expoBackgroundTask({
      ...fake,
      registration: { id: "short" },
      platform: "ios",
      interval: { minutes: 1 },
    }),
  ).toThrow(invalid);
  fake.taskManager.defineTask("foreign", async () => 1);

  const adapter = expoBackgroundTask({
    ...fake,
    registration: { id: "foreign" },
    platform: "ios",
  });

  expect(() =>
    adapter.define({
      registration: { id: "test" },
      runtime: createMockRuntime(),
      diagnostic: () => {},
      handle: async () => report,
    }),
  ).toThrow("another definition");
});

test("infrastructure failure reports provider failure even when the callback resolves", async () => {
  const fake = createFakeExpoBackgroundTask();

  const adapter = expoBackgroundTask({
    ...fake,
    registration: { id: "io-failure" },
    platform: "android",
  });

  const definition = adapter.define({
    registration: { id: "test" },
    runtime: createMockRuntime(),
    diagnostic: () => {},
    handle: async () => ({ ...report, infrastructure: 1 }),
  });

  expect(
    await fake.callbacks.get("io-failure")?.({
      error: null,
      executionInfo: { eventId: "one", taskName: "io-failure" },
    }),
  ).toBe(2);
  definition.dispose();
});

test("a failed synchronous definition does not reserve the registration name", () => {
  const fake = createFakeExpoBackgroundTask();
  const original = fake.taskManager.defineTask;

  fake.taskManager.defineTask = () => {
    throw new Error("Native definition failed.");
  };

  const adapter = expoBackgroundTask({
    ...fake,
    registration: { id: "retry-definition" },
    platform: "ios",
  });

  const host: SchedulerHost = {
    registration: { id: "test" },
    runtime: createMockRuntime(),
    diagnostic: () => {},
    handle: async () => report,
  };

  expect(() => adapter.define(host)).toThrow("Native definition failed.");
  fake.taskManager.defineTask = original;

  const definition = adapter.define(host);

  expect(fake.callbacks.has("retry-definition")).toBe(true);
  definition.dispose();
});

test("reconciliation registers and removes only its own task name", async () => {
  const fake = createFakeExpoBackgroundTask();
  const runtime = createMockRuntime();

  await fake.sdk.registerTaskAsync("someone-else", {
    minimumInterval: 15,
  });

  const adapter = expoBackgroundTask({
    ...fake,
    registration: { id: "native" },
    platform: "android",
  });

  const definition = adapter.define({
    registration: { id: "test" },
    runtime,
    diagnostic: () => {},
    handle: async () => report,
  });

  const intent = {
    enabled: true,
    adapter: adapter.kind,
    revision: 1,
    signature: adapter.signature,
  };

  await definition.reconcile(intent);
  expect(fake.registered("native")).toBe(true);
  expect(fake.registered("someone-else")).toBe(true);
  await definition.reconcile({ ...intent, enabled: false, revision: 2 });
  expect(fake.registered("native")).toBe(false);
  expect(fake.registered("someone-else")).toBe(true);
});

const nativeEvent = (name: string, id: string) => ({
  error: null,
  executionInfo: { eventId: id, taskName: name },
});

test("a throwing handler reports a failed result and the service diagnostic", async () => {
  const fake = createFakeExpoBackgroundTask();
  const diagnostics: string[] = [];

  const adapter = expoBackgroundTask({
    ...fake,
    registration: { id: "throws" },
    platform: "android",
  });

  const definition = adapter.define({
    registration: { id: "test" },
    runtime: createMockRuntime(),
    diagnostic: (code) => {
      diagnostics.push(code);
    },
    handle: async () => {
      throw new Error("infrastructure");
    },
  });

  expect(
    await fake.callbacks.get("throws")?.(nativeEvent("throws", "one")),
  ).toBe(2);
  expect(diagnostics).toEqual(["NATIVE_SERVICE_FAILED"]);
  definition.dispose();
});

test("a native error event is reported without servicing the opportunity", async () => {
  const fake = createFakeExpoBackgroundTask();
  const diagnostics: string[] = [];
  let serviced = 0;

  const adapter = expoBackgroundTask({
    ...fake,
    registration: { id: "event-error" },
    platform: "android",
  });

  const definition = adapter.define({
    registration: { id: "test" },
    runtime: createMockRuntime(),
    diagnostic: (code) => {
      diagnostics.push(code);
    },
    handle: async () => {
      serviced += 1;

      return report;
    },
  });

  expect(
    await fake.callbacks.get("event-error")?.({
      error: { code: 1, message: "native" },
      executionInfo: { eventId: "one", taskName: "event-error" },
    }),
  ).toBe(2);
  expect(diagnostics).toEqual(["NATIVE_EVENT_FAILED"]);
  expect(serviced).toBe(0);
  definition.dispose();
});

test("a handler that outlives its budget ends the callback successfully without a failure diagnostic", async () => {
  const fake = createFakeExpoBackgroundTask();
  const runtime = createMockRuntime();
  const diagnostics: string[] = [];

  const adapter = expoBackgroundTask({
    ...fake,
    registration: { id: "budget" },
    platform: "android",
  });

  const definition = adapter.define({
    registration: { id: "test" },
    runtime,
    diagnostic: (code) => {
      diagnostics.push(code);
    },
    handle: async () => new Promise<RunReport>(() => {}),
  });

  const pending = fake.callbacks.get("budget")?.(nativeEvent("budget", "one"));

  await runtime.flush();
  await runtime.advance(20_000);
  expect(await pending).toBe(1);
  expect(diagnostics).toEqual([]);
  expect(runtime.pendingTimers()).toBe(0);
  definition.dispose();
});

test("an expiration listener that cannot be installed is reported and the opportunity is still serviced", async () => {
  const fake = createFakeExpoBackgroundTask();
  const diagnostics: string[] = [];
  let serviced = 0;

  fake.sdk.addExpirationListener = () => {
    throw new Error("No expiration support.");
  };

  const adapter = expoBackgroundTask({
    ...fake,
    registration: { id: "no-expiration" },
    platform: "ios",
  });

  const definition = adapter.define({
    registration: { id: "test" },
    runtime: createMockRuntime(),
    diagnostic: (code) => {
      diagnostics.push(code);
    },
    handle: async () => {
      serviced += 1;

      return report;
    },
  });

  expect(
    await fake.callbacks.get("no-expiration")?.(
      nativeEvent("no-expiration", "one"),
    ),
  ).toBe(1);
  expect(diagnostics).toEqual(["NATIVE_EXPIRATION_UNAVAILABLE"]);
  expect(serviced).toBe(1);
  expect(await definition.inspect()).toMatchObject({ expiration: "soft-only" });
  definition.dispose();
});

test("a configured interval is registered in minutes and a stale scheduler intent is not applied", async () => {
  const fake = createFakeExpoBackgroundTask();

  const adapter = expoBackgroundTask({
    ...fake,
    registration: { id: "hourly" },
    platform: "android",
    interval: { minutes: 30 },
  });

  const definition = adapter.define({
    registration: { id: "test" },
    runtime: createMockRuntime(),
    diagnostic: () => {},
    handle: async () => report,
  });

  const intent = {
    enabled: true,
    adapter: adapter.kind,
    revision: 1,
    signature: adapter.signature,
  };

  expect(
    await definition.reconcile({
      ...intent,
      signature: "another-configuration",
    }),
  ).toMatchObject({ registered: false, issues: ["REGISTRATION_NOT_APPLIED"] });
  expect(fake.counts().registrations).toBe(0);
  expect(await definition.reconcile(intent)).toMatchObject({
    registered: true,
    interval: 1_800_000,
    issues: [],
  });
  expect(fake.counts().registrations).toBe(1);
  definition.dispose();
});

test("an update with another interval registers it on the next refresh, without another enable()", async () => {
  const queue = createMockQueue();

  const launch = async (minutes: number, stored: number | null) => {
    const fake = createFakeExpoBackgroundTask();

    // What the operating system kept from the version before.
    if (stored !== null) {
      await fake.sdk.registerTaskAsync("updated", { minimumInterval: stored });
    }

    const jobs = new Shift({
      namespace: "updated-interval",
      runtime: createMockRuntime(),
      queue,
      scheduler: expoBackgroundTask({
        ...fake,
        registration: { id: "updated" },
        platform: "android",
        interval: { minutes },
      }),
      tasks: {},
    });

    jobs.background.define();

    return jobs;
  };

  const before = await launch(15, null);

  await before.background.enable();
  await before.dispose();

  const after = await launch(30, 15);

  expect(await after.background.refresh()).toMatchObject({
    desired: { enabled: true },
    observed: { registered: true, interval: 1_800_000, issues: [] },
  });
  await after.dispose();
});
