import type { Harness } from "src/testing/types/Harness";
import type { StoredJob } from "src/types/StoredJob";
import type { QueueSession } from "src/utils/QueueSession";
import { createSubmission } from "src/testing/createSubmission";
import { registerCandidatesTests } from "src/testing/suites/registerCandidatesTests";
import { registerClaimsTests } from "src/testing/suites/registerClaimsTests";
import { registerLeasesTests } from "src/testing/suites/registerLeasesTests";
import { registerMaintenanceTests } from "src/testing/suites/registerMaintenanceTests";
import { registerOtherTests } from "src/testing/suites/registerOtherTests";
import { registerOwnersTests } from "src/testing/suites/registerOwnersTests";
import { registerSettlementsTests } from "src/testing/suites/registerSettlementsTests";
import { registerSubmissionsTests } from "src/testing/suites/registerSubmissionsTests";
import { assert } from "src/testing/utils/assert";
import { claimed } from "src/testing/utils/claimed";

/**
 * Registers conformance tests without importing a test framework.
 *
 * @example
 * ```ts
 * testQueueAdapter({ test, create });
 * ```
 */
export const testQueueAdapter = (options: {
  test: (name: string, run: () => Promise<void>) => void;
  create: () => Promise<Harness>;
  /** Opens a session on a second namespace over the same storage as `first`, when the storage can hold several. */
  isolated?: () => Promise<{
    first: QueueSession;
    other: QueueSession;
    dispose: () => Promise<void>;
  }>;
}) => {
  const register = (name: string, run: (harness: Harness) => Promise<void>) => {
    options.test(name, async () => {
      const harness = await options.create();

      try {
        await run(harness);
      } finally {
        await harness.dispose();
      }
    });
  };

  registerSubmissionsTests(register);
  registerCandidatesTests(register);
  registerClaimsTests(register);
  registerLeasesTests(register);
  registerSettlementsTests(register);
  registerOwnersTests(register);
  registerMaintenanceTests(register);
  registerOtherTests(register);

  if (options.isolated !== undefined) {
    const isolated = options.isolated;

    options.test(
      "namespaces sharing storage never see each other's records",
      async () => {
        const harness = await isolated();

        try {
          const { first, other } = harness;
          const owner = { key: "account", generation: "session" };

          const { concurrency } = (await first.readNamespace()).configuration;

          await first.changeOwner({ owner, action: "activate", at: 1000 });
          await first.submit(createSubmission("one", { owner }));
          await claimed(first, "one");

          // Fill this namespace's limit, so a shared lease count would refuse the other namespace's claim.
          for (let index = 1; index < concurrency; index += 1) {
            await first.submit(createSubmission(`busy-${index}`));
            await claimed(first, `busy-${index}`);
          }

          const dedupe = {
            scope: "work",
            key: "sync",
            mode: "join-pending",
            fingerprint: "operation",
          } satisfies NonNullable<StoredJob["dedupe"]>;

          await first.submit(createSubmission("waiting", { dedupe }));
          await first.changeSchedulerIntent({
            enabled: true,
            adapter: "mock",
            signature: "",
          });

          assert(
            (await other.readJob("one")) === null,
            "A job leaked into another namespace.",
          );
          assert(
            (await other.queryJobs({ limit: 10, order: "oldest" })).length ===
              0 && (await other.countPending()) === 0,
            "Another namespace's jobs were listed or counted.",
          );
          assert(
            (await other.readOwner(owner)) === null,
            "An owner leaked into another namespace.",
          );
          assert(
            (await other.readSchedulerIntent()).enabled === false,
            "Scheduling intent leaked into another namespace.",
          );

          await other.changeOwner({ owner, action: "activate", at: 1000 });
          await other.submit(createSubmission("one", { owner }));
          assert(
            (await other.submit(createSubmission("joined", { dedupe }))).job
              .id === "joined",
            "A dedupe slot leaked into another namespace.",
          );

          assert(
            (await other.queryCandidates({ at: 1000, limit: 10 })).jobs
              .map((job) => job.id)
              .sort()
              .join() === "joined,one",
            "A same-named job in another namespace was not its own job.",
          );
          await claimed(other, "one");
          assert(
            (await first.readJob("one"))?.claim.fence === 1,
            "A claim in one namespace changed another namespace's job.",
          );
        } finally {
          await harness.dispose();
        }
      },
    );
  }
};
