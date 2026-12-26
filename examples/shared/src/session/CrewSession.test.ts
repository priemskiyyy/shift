import { expect, test } from "vitest";
import { Shift } from "@priemskiyyy/shift";
import { createMockQueue, createMockRuntime } from "@priemskiyyy/shift/mock";
import { CrewSession } from "./CrewSession";

type Boundary = "intent" | "revoke" | "activation" | "completion";

const createFixture = () => {
  const runtime = createMockRuntime();
  const queue = createMockQueue();
  const records = new Map<string, string>();

  let failure: Boundary | null = null;

  const fail = (boundary: Boundary) => {
    if (failure !== boundary) {
      return;
    }

    failure = null;

    throw new Error(`Interrupted at ${boundary}.`);
  };

  const jobs = new Shift({
    namespace: "crew-session",
    runtime,
    tasks: {},
    queue: {
      ...queue,
      open: async (options) => {
        const session = await queue.open(options);
        const changeOwner = session.changeOwner;

        session.changeOwner = async (request) => {
          const result = await changeOwner(request);

          if (request.action === "revoke") {
            fail("revoke");
          }

          if (
            request.action === "activate" &&
            result.descriptor.key.includes("grace")
          ) {
            fail("activation");
          }

          return result;
        };

        return session;
      },
    },
  });

  const storage = {
    getItemAsync: async (key: string) => records.get(key) ?? null,
    setItemAsync: async (key: string, value: string) => {
      if (value.includes('"status":"active"')) {
        fail("completion");
      }

      records.set(key, value);

      if (value.includes('"status":"switching"')) {
        fail("intent");
      }
    },
  };

  return {
    jobs,
    records,
    create: () =>
      new CrewSession({
        owners: jobs.owners,
        storage,
        randomUUID: runtime.randomUUID,
      }),
    failAt: (boundary: Boundary) => {
      failure = boundary;
    },
  };
};

const expectRecoveryAfter = async (boundary: Boundary) => {
  const fixture = createFixture();
  const first = fixture.create();
  const original = await first.activate("ada");

  fixture.failAt(boundary);
  await expect(first.activate("grace")).rejects.toThrow("Interrupted");

  const restarted = fixture.create();
  const restored = await restarted.restore();

  expect(restored?.crew).toBe("grace");
  expect(await original.owner.read()).toMatchObject({
    value: { state: "revoked" },
  });
  expect(await restored?.owner.read()).toMatchObject({
    value: { state: "active" },
  });
  expect(await restarted.restore()).toEqual(restored);
  await fixture.jobs.dispose();
};

test("reopening the app preserves the crew generation and repeated activation is idempotent", async () => {
  const fixture = createFixture();
  const first = fixture.create();

  expect(await first.restore()).toBeNull();

  const activated = await first.activate("ada");
  const restarted = fixture.create();

  expect(await restarted.restore()).toEqual(activated);
  expect(await restarted.activate("ada")).toEqual(activated);
  await fixture.jobs.dispose();
});

test("a crew switch interrupted before it is recorded recovers on restart", () =>
  expectRecoveryAfter("intent"));

test("a crew switch interrupted after revoking the old generation recovers on restart", () =>
  expectRecoveryAfter("revoke"));

test("a crew switch interrupted after activating the new generation recovers on restart", () =>
  expectRecoveryAfter("activation"));

test("a crew switch interrupted before its completion record recovers on restart", () =>
  expectRecoveryAfter("completion"));

test("overlapping crew changes run in order without reusing revoked generations", async () => {
  const fixture = createFixture();
  const session = fixture.create();

  const [first, second, last] = await Promise.all([
    session.activate("ada"),
    session.activate("grace"),
    session.activate("ada"),
  ]);

  expect(first.generation).not.toBe(last.generation);
  expect(await first.owner.read()).toMatchObject({
    value: { state: "revoked" },
  });
  expect(await second.owner.read()).toMatchObject({
    value: { state: "revoked" },
  });
  expect(await last.owner.read()).toMatchObject({ value: { state: "active" } });
  expect(await fixture.create().restore()).toEqual(last);
  await fixture.jobs.dispose();
});

test("malformed session data cannot silently activate a fresh generation", async () => {
  const fixture = createFixture();

  fixture.records.set("session-v1", '{"status":"active"}');
  await expect(fixture.create().restore()).rejects.toThrow();
  expect(fixture.jobs.status.get()).toEqual({ status: "uninitialized" });
  await fixture.jobs.dispose();
});
