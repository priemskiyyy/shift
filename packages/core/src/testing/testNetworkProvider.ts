import type { NetworkProviderHarness } from "src/testing/types/NetworkProviderHarness";

const assert = (condition: boolean, message: string) => {
  if (!condition) {
    throw new Error(message);
  }
};

const isEvidence = (value: boolean | string) =>
  value === true || value === false || value === "unknown";

/**
 * Registers network provider conformance tests without importing a test
 * framework: a cold factory, evidence that is `true`, `false` or `"unknown"`,
 * and listeners that each unsubscribe removes alone.
 *
 * @example
 * ```ts
 * testNetworkProvider({ test, create });
 * ```
 */
export const testNetworkProvider = (options: {
  test: (name: string, run: () => Promise<void>) => void;
  create: () => NetworkProviderHarness;
}) => {
  const register = (
    name: string,
    run: (harness: NetworkProviderHarness) => Promise<void>,
  ) => {
    options.test(name, () => run(options.create()));
  };

  register("creating a provider subscribes to nothing", async (harness) => {
    assert(harness.listeners() === 0, "The provider subscribed on creation.");
  });

  register(
    "read answers true, false or unknown for both fields and leaves no listener",
    async ({ provider, change, listeners }) => {
      for (let turn = 0; turn < 2; turn += 1) {
        const evidence = await provider.read();

        assert(
          isEvidence(evidence.online) && isEvidence(evidence.unmetered),
          "Read must answer true, false or unknown for online and unmetered.",
        );
        change();
      }

      assert(listeners() === 0, "Read left a listener on the source.");
    },
  );

  register(
    "a change reaches every subscriber",
    async ({ provider, change, listeners }) => {
      const heard = { first: 0, second: 0 };

      const unsubscribeFirst = provider.subscribe(() => {
        heard.first += 1;
      });

      const unsubscribeSecond = provider.subscribe(() => {
        heard.second += 1;
      });

      const before = { ...heard };

      change();
      assert(
        heard.first > before.first && heard.second > before.second,
        "A change did not reach every subscriber.",
      );
      unsubscribeFirst();
      unsubscribeSecond();
      assert(listeners() === 0, "Unsubscribing left a listener behind.");
    },
  );

  register(
    "an unsubscribe removes its own listener and no other",
    async ({ provider, change, listeners }) => {
      const heard = { first: 0, second: 0 };

      const unsubscribeFirst = provider.subscribe(() => {
        heard.first += 1;
      });

      const unsubscribeSecond = provider.subscribe(() => {
        heard.second += 1;
      });

      const held = listeners();

      unsubscribeFirst();
      assert(
        listeners() === held - 1,
        "Unsubscribing must remove exactly one listener.",
      );

      const before = { ...heard };

      change();
      assert(heard.first === before.first, "A removed listener was called.");
      assert(
        heard.second > before.second,
        "The remaining listener stopped hearing changes.",
      );
      unsubscribeSecond();
    },
  );

  register(
    "unsubscribing twice is harmless and keeps the other listener",
    async ({ provider, change, listeners }) => {
      let heard = 0;
      const unsubscribe = provider.subscribe(() => {});

      const unsubscribeOther = provider.subscribe(() => {
        heard += 1;
      });

      const held = listeners();

      unsubscribe();
      unsubscribe();
      assert(
        listeners() === held - 1,
        "A second unsubscribe removed another listener.",
      );

      const before = heard;

      change();
      assert(heard > before, "A second unsubscribe silenced another listener.");
      unsubscribeOther();
    },
  );
};
