import fc from "fast-check";
import { expect, test } from "vitest";

import type { LeaseToken } from "src/types/LeaseToken";
import { createMockQueue } from "src/mock/createMockQueue";
import { createSubmission } from "src/testing/createSubmission";

const open = () =>
  createMockQueue().open({
    namespace: "model",
    configuration: {
      concurrency: 2,
      capacity: 3,
      installation: null,
      requireBinding: false,
    },
  });

test("the fencing counter rejects a stale writer even if execution identifiers collide", async () => {
  const session = await open();

  try {
    await session.submit(createSubmission("job"));

    const job = await session.readJob("job");

    if (job === null) {
      throw new Error("Fixture disappeared.");
    }

    const claim = await session.claim({
      job,
      task: job.task,
      at: 1000,
      duration: 1000,
      runner: { id: "collision" },
      execution: { id: "collision" },
    });

    if (claim.status !== "applied" || claim.job.lifecycle.state !== "running") {
      throw new Error("Claim failed.");
    }

    const old = claim.job.lifecycle.lease;

    await session.recover({ at: 2001, limit: 10 });

    const recovered = await session.readJob("job");

    if (recovered === null) {
      throw new Error("Fixture disappeared.");
    }

    const replacement = await session.claim({
      job: recovered,
      task: recovered.task,
      at: 4000,
      duration: 1000,
      runner: old.runner,
      execution: old.execution,
    });

    expect(replacement.status).toBe("applied");
    expect(
      await session.renew({ lease: old, at: 4001, duration: 1000 }),
    ).toMatchObject({ status: "stale", reason: "replaced" });
  } finally {
    await session.close();
  }
});

test("seeded command sequences preserve terminal states, monotonic revisions and stale-writer fencing", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(
        fc.record({
          job: fc.integer({ min: 0, max: 2 }),
          operation: fc.constantFrom(
            "claim",
            "authorize",
            "settle",
            "cancel",
            "recover",
            "renew",
          ),
        }),
        { minLength: 5, maxLength: 60 },
      ),
      async (commands) => {
        const session = await open();
        const leases = new Map<string, LeaseToken>();
        const terminal = new Map<string, string>();
        const revisions = new Map<string, number>();
        let at = 1000;

        try {
          for (const id of ["0", "1", "2"]) {
            await session.submit(createSubmission(id));
          }

          for (const command of commands) {
            const id = command.job.toString();
            const job = await session.readJob(id);

            if (job === null) {
              throw new Error("Accepted model identity disappeared.");
            }

            const lease = leases.get(id);

            if (command.operation === "claim") {
              const result = await session.claim({
                job,
                task: job.task,
                runner: { id: "model" },
                execution: { id: `${at}` },
                at,
                duration: 1000,
              });

              if (
                result.status === "applied" &&
                result.job.lifecycle.state === "running"
              ) {
                leases.set(id, result.job.lifecycle.lease);
              }
            }

            if (
              command.operation === "authorize" &&
              lease !== undefined &&
              job.lifecycle.state === "running" &&
              job.lifecycle.phase === "preparing"
            ) {
              await session.authorizeInvocation({ lease, at });
            }

            if (command.operation === "settle" && lease !== undefined) {
              await session.settle({
                lease,
                at,
                outcome: {
                  status: "succeeded",
                  output: { kind: "json", value: "model-output" },
                },
              });
            }

            if (command.operation === "cancel") {
              await session.requestCancel({ job, at, reason: "model" });
            }

            if (command.operation === "recover") {
              at += 1001;
              await session.recover({ at, limit: 10 });
            }

            if (command.operation === "renew" && lease !== undefined) {
              const before = await session.readJob(id);

              const result = await session.renew({
                lease: { ...lease, fence: lease.fence + 10 },
                at,
                duration: 1000,
              });

              expect(result.status).toBe("stale");
              expect(await session.readJob(id)).toEqual(before);
            }

            const current = await session.readJob(id);

            if (current === null) {
              throw new Error("Model identity disappeared.");
            }

            expect(current.revision).toBeGreaterThanOrEqual(
              revisions.get(id) ?? 1,
            );
            revisions.set(id, current.revision);

            if (terminal.has(id)) {
              expect(current.lifecycle.state).toBe(terminal.get(id));
            }

            if (
              ["succeeded", "cancelled", "expired", "failed"].includes(
                current.lifecycle.state,
              )
            ) {
              terminal.set(id, current.lifecycle.state);
            }

            expect(current.counts.failure).toBe(0);
            at += 1;
          }
        } finally {
          await session.close();
        }
      },
    ),
    { seed: 0x51f7, numRuns: 75 },
  );
});

test("asserting authority reads without writing, so it publishes no change", async () => {
  const session = await open();

  try {
    await session.submit(createSubmission("job"));

    const job = await session.readJob("job");

    if (job === null) {
      throw new Error("Fixture disappeared.");
    }

    const claim = await session.claim({
      job,
      task: job.task,
      at: 1000,
      duration: 60_000,
      runner: { id: "runner" },
      execution: { id: "execution" },
    });

    if (claim.status !== "applied" || claim.job.lifecycle.state !== "running") {
      throw new Error("Claim failed.");
    }

    const revision = await session.readRevision();
    let published = 0;

    const stop = session.observe(() => {
      published += 1;
    });

    const checked = await session.assertCurrent({
      lease: claim.job.lifecycle.lease,
      at: 1001,
    });

    expect(checked.status).toBe("applied");
    expect(published).toBe(0);
    expect(await session.readRevision()).toBe(revision);
    stop();
  } finally {
    await session.close();
  }
});
