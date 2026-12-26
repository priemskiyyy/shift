import { expect, test } from "vitest";

import type { NetworkEvidence } from "src/types/NetworkEvidence";
import type { NetworkProvider } from "src/types/NetworkProvider";
import type { NetworkProviderHarness } from "src/testing/types/NetworkProviderHarness";
import { testNetworkProvider } from "src/testing/testNetworkProvider";

const CHECKS = {
  cold: "creating a provider subscribes to nothing",
  read: "read answers true, false or unknown for both fields and leaves no listener",
  reach: "a change reaches every subscriber",
  own: "an unsubscribe removes its own listener and no other",
  twice: "unsubscribing twice is harmless and keeps the other listener",
};

const createSource = () => {
  const listeners = new Set<() => void>();

  return {
    listeners,
    emit: () => {
      for (const listener of [...listeners]) {
        listener();
      }
    },
  };
};

type Source = ReturnType<typeof createSource>;

const sourceProvider = (
  source: Source,
  evidence: NetworkEvidence = { online: true, unmetered: "unknown" },
): NetworkProvider => ({
  read: async () => evidence,
  subscribe: (listener) => {
    source.listeners.add(listener);

    return () => {
      source.listeners.delete(listener);
    };
  },
});

const harnessOf = (
  source: Source,
  provider: NetworkProvider,
): NetworkProviderHarness => ({
  provider,
  change: source.emit,
  listeners: () => source.listeners.size,
});

const failedChecks = async (create: () => NetworkProviderHarness) => {
  const checks: Array<{ name: string; run: () => Promise<void> }> = [];

  testNetworkProvider({
    test: (name, run) => {
      checks.push({ name, run });
    },
    create,
  });

  const failed: string[] = [];

  for (const check of checks) {
    try {
      await check.run();
    } catch {
      failed.push(check.name);
    }
  }

  return failed;
};

test("a provider that keeps the contract passes every check", async () => {
  const source = createSource();

  expect(
    await failedChecks(() => harnessOf(source, sourceProvider(source))),
  ).toEqual([]);
});

test("a provider that subscribes while it is created fails the cold check", async () => {
  expect(
    await failedChecks(() => {
      const source = createSource();
      const provider = sourceProvider(source);

      provider.subscribe(() => {});

      return harnessOf(source, provider);
    }),
  ).toContain(CHECKS.cold);
});

test("evidence outside true, false and unknown fails the read check", async () => {
  expect(
    await failedChecks(() => {
      const source = createSource();

      const provider: NetworkProvider = {
        ...sourceProvider(source),
        // @ts-expect-error a provider written in JavaScript can answer anything.
        read: async () => ({ online: "yes", unmetered: true }),
      };

      return harnessOf(source, provider);
    }),
  ).toContain(CHECKS.read);
});

test("a read that leaves a listener behind fails the read check", async () => {
  expect(
    await failedChecks(() => {
      const source = createSource();
      const base = sourceProvider(source);

      const provider: NetworkProvider = {
        ...base,
        read: async () => {
          base.subscribe(() => {});

          return { online: true, unmetered: true };
        },
      };

      return harnessOf(source, provider);
    }),
  ).toContain(CHECKS.read);
});

test("a source that never announces a change fails the reach check", async () => {
  expect(
    await failedChecks(() => {
      const source = createSource();

      return {
        ...harnessOf(source, sourceProvider(source)),
        change: () => {},
      };
    }),
  ).toContain(CHECKS.reach);
});

test("an unsubscribe that clears every listener fails the own-listener check", async () => {
  expect(
    await failedChecks(() => {
      const source = createSource();

      const provider: NetworkProvider = {
        ...sourceProvider(source),
        subscribe: (listener) => {
          source.listeners.add(listener);

          return () => {
            source.listeners.clear();
          };
        },
      };

      return harnessOf(source, provider);
    }),
  ).toContain(CHECKS.own);
});

test("a second unsubscribe that removes another listener fails the twice check", async () => {
  expect(
    await failedChecks(() => {
      const source = createSource();

      const provider: NetworkProvider = {
        ...sourceProvider(source),
        subscribe: (listener) => {
          source.listeners.add(listener);

          return () => {
            const newest = [...source.listeners].pop();

            if (newest !== undefined) {
              source.listeners.delete(newest);
            }
          };
        },
      };

      return harnessOf(source, provider);
    }),
  ).toContain(CHECKS.twice);
});
