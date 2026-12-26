import { expect, test } from "vitest";

import type { LeaseToken } from "src/types/LeaseToken";
import { createMockQueue } from "src/mock/createMockQueue";
import { createSubmission } from "src/testing/createSubmission";
import { checkLease } from "src/utils/internal/protocol/checkLease";

const setup = async () => {
  const session = await createMockQueue().open({
    namespace: "lease",
    configuration: {
      concurrency: 1,
      capacity: 10,
      installation: null,
      requireBinding: false,
    },
  });

  await session.submit(createSubmission("job"));

  const job = await session.readJob("job");

  if (job === null) {
    throw new Error("Fixture disappeared.");
  }

  const claimed = await session.claim({
    job,
    task: job.task,
    at: 1000,
    duration: 1000,
    runner: { id: "runner" },
    execution: { id: "execution" },
  });

  if (
    claimed.status !== "applied" ||
    claimed.job.lifecycle.state !== "running"
  ) {
    throw new Error("Claim failed.");
  }

  await session.close();

  return { job: claimed.job, lease: claimed.job.lifecycle.lease };
};

test("a current lease is accepted until the instant it expires", async () => {
  const { job, lease } = await setup();

  expect(checkLease(job, lease, 1999)).toMatchObject({ status: "current" });
  expect(checkLease(job, lease, 2000)).toEqual({
    status: "stale",
    reason: "expired",
  });
});

test("a lease for another job, a settled job or a replaced claim is stale", async () => {
  const { job, lease } = await setup();

  const other: LeaseToken = { ...lease, job: { id: "other" } };
  const replaced: LeaseToken = { ...lease, fence: lease.fence + 1 };
  const stranger: LeaseToken = { ...lease, runner: { id: "someone-else" } };

  expect(checkLease(job, other, 1500)).toEqual({
    status: "stale",
    reason: "identity",
  });
  expect(checkLease(job, replaced, 1500)).toEqual({
    status: "stale",
    reason: "replaced",
  });
  expect(checkLease(job, stranger, 1500)).toEqual({
    status: "stale",
    reason: "replaced",
  });
  expect(
    checkLease(
      { ...job, lifecycle: { state: "cancelled", reason: "x" } },
      lease,
      1500,
    ),
  ).toEqual({ status: "stale", reason: "settled" });
  expect(
    checkLease({ ...job, payload: { status: "pruned", at: 1 } }, lease, 1500),
  ).toEqual({ status: "stale", reason: "payload" });
});
