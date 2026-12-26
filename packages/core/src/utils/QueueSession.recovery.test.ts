import { expect, test } from "vitest";

import type { LeaseToken } from "src/types/LeaseToken";
import { createMockQueue } from "src/mock/createMockQueue";
import { createSubmission } from "src/testing/createSubmission";

const owner = { key: "account", generation: "one" };

const open = async () => {
  const session = await createMockQueue().open({
    namespace: "recovery",
    configuration: {
      concurrency: 2,
      capacity: 10,
      installation: null,
      requireBinding: false,
    },
  });

  await session.changeOwner({ owner, action: "activate", at: 500 });

  return session;
};

const claimOwned = async (
  session: Awaited<ReturnType<typeof open>>,
  id: string,
): Promise<LeaseToken> => {
  await session.submit(createSubmission(id, { owner }));

  const job = await session.readJob(id);

  if (job === null) {
    throw new Error("Fixture disappeared.");
  }

  const claimed = await session.claim({
    job,
    task: job.task,
    at: 1000,
    duration: 1000,
    runner: { id: "runner" },
    execution: { id: `execution-${id}` },
  });

  if (
    claimed.status !== "applied" ||
    claimed.job.lifecycle.state !== "running"
  ) {
    throw new Error("Claim failed.");
  }

  return claimed.job.lifecycle.lease;
};

test("a running job whose owner generation was revoked is cancelled on recovery", async () => {
  const session = await open();

  await claimOwned(session, "revoked");
  await session.changeOwner({ owner, action: "revoke", at: 1100 });
  expect(await session.recover({ at: 1200, limit: 10 })).toBe(1);
  expect((await session.readJob("revoked"))?.lifecycle).toEqual({
    state: "cancelled",
    reason: "owner-revoked",
  });
  await session.close();
});

test("a running job whose owner was paused is interrupted without a crash strike", async () => {
  const session = await open();

  await claimOwned(session, "paused");
  await session.changeOwner({ owner, action: "pause", at: 1100 });
  expect(await session.recover({ at: 1200, limit: 10 })).toBe(1);
  expect(await session.readJob("paused")).toMatchObject({
    lifecycle: { state: "queued", reason: "interruption-recovery" },
    counts: { interruption: 1, noProgress: 0 },
  });
  await session.close();
});

test("a cancellation requested while a job runs is applied on recovery", async () => {
  const session = await open();

  await claimOwned(session, "cancelled");
  expect(
    await session.requestCancel({
      job: { id: "cancelled" },
      reason: "operator",
      at: 1100,
    }),
  ).toEqual({ status: "requested" });
  expect(await session.recover({ at: 1200, limit: 10 })).toBe(1);
  expect((await session.readJob("cancelled"))?.lifecycle).toEqual({
    state: "cancelled",
    reason: "operator",
  });
  await session.close();
});

test("a job whose lease is still valid is left running", async () => {
  const session = await open();

  await claimOwned(session, "leased");
  expect(await session.recover({ at: 1500, limit: 10 })).toBe(0);
  expect((await session.readJob("leased"))?.lifecycle.state).toBe("running");
  await session.close();
});

test("a revoked owner generation can never be activated again and cannot be changed", async () => {
  const session = await open();

  await session.changeOwner({ owner, action: "revoke", at: 600 });
  await expect(
    session.changeOwner({ owner, action: "activate", at: 700 }),
  ).rejects.toMatchObject({ code: "OWNER_REVOKED" });
  await expect(
    session.changeOwner({ owner, action: "pause", at: 700 }),
  ).rejects.toMatchObject({ code: "OWNER_REVOKED" });
  expect(
    (await session.changeOwner({ owner, action: "revoke", at: 800 })).state,
  ).toBe("revoked");
  await session.close();
});

test("a second generation cannot replace an unrevoked one and unknown generations cannot be paused", async () => {
  const session = await open();

  await expect(
    session.changeOwner({
      owner: { key: "account", generation: "two" },
      action: "activate",
      at: 600,
    }),
  ).rejects.toMatchObject({ code: "OWNER_CONFLICT" });
  await expect(
    session.changeOwner({
      owner: { key: "other", generation: "one" },
      action: "pause",
      at: 600,
    }),
  ).rejects.toMatchObject({ code: "OWNER_CONFLICT" });
  await session.changeOwner({ owner, action: "pause", at: 700 });
  await expect(
    session.changeOwner({ owner, action: "activate", at: 800 }),
  ).rejects.toMatchObject({ code: "OWNER_CONFLICT" });
  expect(
    (await session.changeOwner({ owner, action: "resume", at: 900 })).state,
  ).toBe("active");
  await session.close();
});
