import { Reach } from "@priemskiyyy/reach";
import { observed } from "@priemskiyyy/reach/mock";
import type { ObservationInput } from "@priemskiyyy/reach/mock";
import { expect, test } from "vitest";

import type { ReachLike } from "src/types/ReachLike";
import { accepted } from "src/mock/accepted";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { createMockScheduler } from "src/mock/createMockScheduler";
import { createNetwork, OFFLINE, ONLINE } from "src/utils/network.fixture";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

const createGated = (network: ReachLike) => {
  const ran: string[] = [];
  const runtime = createMockRuntime();
  const scheduler = createMockScheduler();

  const jobs = createShift({
    network,
    runtime,
    scheduler,
    tasks: {
      online: task({
        constraints: { network: "online" },
        run: () => {
          ran.push("online");
        },
      }),
      unmetered: task({
        constraints: { network: "unmetered" },
        run: () => {
          ran.push("unmetered");
        },
      }),
      plain: task({
        run: () => {
          ran.push("plain");
        },
      }),
    },
  });

  return { jobs, ran, runtime, scheduler };
};

const UNKNOWN = { status: "unknown" } satisfies { status: "unknown" };

const UNSUPPORTED = { status: "unsupported" } satisfies {
  status: "unsupported";
};

const EVIDENCE: { says: string; report: ObservationInput; runs: string[] }[] = [
  {
    says: "online and not metered",
    report: { ...ONLINE, cost: { metered: observed(false) } },
    runs: ["online", "unmetered"],
  },
  {
    says: "online and metered",
    report: { ...ONLINE, cost: { metered: observed(true) } },
    runs: ["online"],
  },
  {
    says: "online, and nothing about the cost",
    report: ONLINE,
    runs: ["online"],
  },
  {
    says: "offline, on a source that calls the cost free",
    report: { ...OFFLINE, cost: { metered: observed(false) } },
    runs: [],
  },
  {
    says: "connected, with an internet nobody could prove",
    report: {
      connection: ONLINE.connection,
      internet: { status: UNKNOWN },
      cost: { metered: observed(false) },
    },
    runs: [],
  },
  {
    says: "an internet without a connection it could name",
    report: {
      connection: { status: UNKNOWN },
      internet: ONLINE.internet,
      cost: { metered: observed(false) },
    },
    runs: [],
  },
  {
    says: "connected, on a source that does not look at the internet",
    report: {
      connection: ONLINE.connection,
      internet: { status: UNSUPPORTED },
      cost: { metered: observed(false) },
    },
    runs: ["online", "unmetered"],
  },
  {
    says: "disconnected, on a source that does not look at the internet",
    report: {
      connection: OFFLINE.connection,
      internet: { status: UNSUPPORTED },
      cost: { metered: observed(false) },
    },
    runs: [],
  },
];

for (const { says, report, runs } of EVIDENCE) {
  test(`evidence that says ${says} runs ${runs.join(" and ") || "nothing"}`, async () => {
    const { network } = createNetwork({ initial: report });
    const { jobs, ran } = createGated(network);

    accepted(await jobs.task("online").enqueue());
    accepted(await jobs.task("unmetered").enqueue());
    await jobs.run();
    expect(ran).toEqual(runs);
    await jobs.dispose();
  });
}

test("a wake opens the source by itself, asks it once, and closes it again", async () => {
  const { network, source } = createNetwork({ refresh: "held" });
  const { jobs, ran, runtime, scheduler } = createGated(network);

  await jobs.background.enable();
  jobs.background.define();
  accepted(await jobs.task("online").enqueue());
  accepted(await jobs.task("online").enqueue());
  expect(source.stats()).toMatchObject({ opens: 0, refreshes: 0 });

  runtime.setAppState("background");

  const wake = scheduler.controls.deliver();

  await runtime.flush();
  expect(ran).toEqual([]);
  source.resolveRefresh(ONLINE);
  await wake;

  expect(ran).toEqual(["online", "online"]);
  expect(source.stats()).toMatchObject({
    opens: 1,
    refreshes: 1,
    activeSessions: 0,
  });
  await jobs.dispose();
});

test("a wake without a gated job never touches the network", async () => {
  const { network, source } = createNetwork({ initial: ONLINE });
  const { jobs, ran } = createGated(network);

  accepted(await jobs.task("plain").enqueue());
  await jobs.run();
  expect(ran).toEqual(["plain"]);
  expect(source.stats().opens).toBe(0);
  await jobs.dispose();
});

test("a source that has answered is not asked again, so a slow reachability probe can end", async () => {
  const { network, source } = createNetwork({
    initial: { connection: ONLINE.connection },
  });

  const { jobs, ran, runtime } = createGated(network);

  accepted(await jobs.task("online").enqueue());
  await jobs.start();
  await runtime.advance(5000);
  expect(ran).toEqual([]);
  expect(source.stats().refreshes).toBe(0);

  source.emit(ONLINE);
  await runtime.flush();
  expect(ran).toEqual(["online"]);
  await jobs.dispose();
});

test("a source that failed is asked again by the next opportunity", async () => {
  const { network, source } = createNetwork({ initial: ONLINE });
  const { jobs, ran } = createGated(network);
  const lease = network.start();

  source.reportError(new Error("NetInfo did not answer."));
  accepted(await jobs.task("online").enqueue());
  await jobs.run();
  expect(ran).toEqual(["online"]);
  lease.release();
  await jobs.dispose();
});

for (const { fails, options, prepare } of [
  { fails: "never opens", options: { open: "held" } },
  { fails: "never answers", options: { refresh: "held" } },
  {
    fails: "cannot be opened",
    prepare: (source) => {
      source.failNextOpen(new Error("NetInfo is not linked."));
    },
  },
] satisfies {
  fails: string;
  options?: Parameters<typeof createNetwork>[0];
  prepare?: (source: ReturnType<typeof createNetwork>["source"]) => void;
}[]) {
  test(`a source that ${fails} keeps gated work queued, says so once, and is let go`, async () => {
    const { network, source } = createNetwork(options);
    const { jobs, ran, runtime } = createGated(network);

    prepare?.(source);
    accepted(await jobs.task("online").enqueue());
    accepted(await jobs.task("online").enqueue());
    accepted(await jobs.task("plain").enqueue());

    const run = jobs.run();

    await runtime.advance(1000);
    expect((await run).started).toBe(1);
    expect(ran).toEqual(["plain"]);
    expect(jobs.diagnostics.get().map(({ code }) => code)).toEqual([
      "CONDITION_UNAVAILABLE",
    ]);
    expect(source.stats().activeSessions).toBe(0);
    await jobs.dispose();
  });
}

test("start holds the source open, runs what waited when the network comes back, and stop lets it go", async () => {
  const { network, source } = createNetwork({ initial: OFFLINE });
  const { jobs, ran, runtime } = createGated(network);

  accepted(await jobs.task("online").enqueue());
  await jobs.start();
  await runtime.flush();
  expect(ran).toEqual([]);
  expect(source.stats()).toMatchObject({ opens: 1, activeSessions: 1 });

  source.emit(ONLINE);
  await runtime.flush();
  expect(ran).toEqual(["online"]);

  await jobs.stop();
  expect(source.stats()).toMatchObject({ opens: 1, activeSessions: 0 });
  await jobs.dispose();
});

test("the application's own lease outlives a disposed Shift", async () => {
  const { network, source } = createNetwork({ initial: ONLINE });
  const { jobs } = createGated(network);
  const lease = network.start();

  accepted(await jobs.task("online").enqueue());
  await jobs.start();
  await jobs.dispose();
  expect(source.stats().activeSessions).toBe(1);
  expect(network.status.get().state).toBe("running");
  lease.release();
});

test("a disposed Reach stops only the jobs that need it", async () => {
  const { network } = createNetwork({ initial: ONLINE });
  const { jobs, ran, runtime } = createGated(network);

  network.dispose();
  accepted(await jobs.task("online").enqueue());
  accepted(await jobs.task("plain").enqueue());
  await jobs.start();
  await runtime.flush();
  expect(ran).toEqual(["plain"]);
  expect(jobs.diagnostics.get()).toContainEqual(
    expect.objectContaining({ code: "CONDITION_UNAVAILABLE" }),
  );
  await jobs.dispose();
});

test("a wrapper of the application says what is enough for it", async () => {
  const network = new Reach({
    adapter: createNetwork({
      initial: {
        connection: { ...ONLINE.connection, type: observed("wifi") },
        internet: ONLINE.internet,
      },
    }).source.adapter,
  });

  const { jobs, ran } = createGated({
    start: () => network.start(),
    refresh: () => network.refresh(),
    state: {
      subscribe: network.state.subscribe,
      get: () => {
        const state = network.state.get();

        if (state.connection.type !== "wifi") {
          return state;
        }

        return { ...state, cost: { metered: false } };
      },
    },
  });

  accepted(await jobs.task("unmetered").enqueue());
  await jobs.run();
  expect(ran).toEqual(["unmetered"]);
  await jobs.dispose();
});
