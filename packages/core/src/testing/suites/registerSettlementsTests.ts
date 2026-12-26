import type { Register } from "src/testing/types/Register";
import type { Settlement } from "src/types/Settlement";
import { createSubmission } from "src/testing/createSubmission";
import { assert } from "src/testing/utils/assert";
import { claimed } from "src/testing/utils/claimed";
import { claimRequest } from "src/testing/utils/claimRequest";
import { failure } from "src/testing/utils/failure";
import { rejection } from "src/testing/utils/rejection";
import { success } from "src/testing/utils/success";

export const registerSettlementsTests = (register: Register) => {
  register(
    "committed cancellation wins a late handler success",
    async ({ first, second }) => {
      await first.submit(createSubmission("one"));

      const job = await first.readJob("one");

      if (job === null) {
        throw new Error("Accepted job disappeared.");
      }

      const claimed = await first.claim(claimRequest(job, "a"));

      if (
        claimed.status !== "applied" ||
        claimed.job.lifecycle.state !== "running"
      ) {
        throw new Error("Claim failed.");
      }

      const lease = claimed.job.lifecycle.lease;

      await first.authorizeInvocation({ lease, at: 1000 });
      await second.requestCancel({
        job: { id: job.id },
        reason: "user-request",
        at: 1001,
      });
      await first.settle({
        lease,
        at: 1002,
        outcome: { status: "succeeded", output: { kind: "absent" } },
      });

      const current = await first.readJob(job.id);

      assert(
        current?.lifecycle.state === "cancelled",
        "Cancellation was overwritten by success.",
      );
      assert(
        current?.effect.outcome === "unknown",
        "Cancellation claimed to undo an effect.",
      );
    },
  );

  register(
    "a failed settlement retries no sooner than one second and only within the retry budget",
    async ({ first }) => {
      const base = createSubmission("flaky");

      const policy = {
        ...base.policy,
        retry: { ...base.policy.retry, maxRetries: 1 },
      };

      await first.submit({ ...base, policy });
      await first.submit(createSubmission("long", { policy }));
      await first.submit(createSubmission("final"));

      const brief = await claimed(first, "flaky", "r1", 1000);

      const early = await first.settle({
        lease: brief.lease,
        at: 5000,
        outcome: { status: "failed", error: failure, retry: 10 },
      });

      assert(
        early.status === "applied" &&
          early.job.lifecycle.state === "queued" &&
          early.job.lifecycle.reason === "retry" &&
          early.job.timestamps.eligible === 6000,
        "A retry was scheduled sooner than one second.",
      );

      const again = await claimed(first, "flaky", "r2", 6000);

      const exhausted = await first.settle({
        lease: again.lease,
        at: 7000,
        outcome: { status: "failed", error: failure, retry: 5000 },
      });

      assert(
        exhausted.status === "applied" &&
          exhausted.job.lifecycle.state === "failed" &&
          exhausted.job.counts.failure === 2,
        "A failure beyond the retry budget was retried.",
      );

      const long = await claimed(first, "long", "r3", 1000);

      const delayed = await first.settle({
        lease: long.lease,
        at: 5000,
        outcome: { status: "failed", error: failure, retry: 5000 },
      });

      assert(
        delayed.status === "applied" &&
          delayed.job.timestamps.eligible === 10_000,
        "A long retry delay was not honored.",
      );

      const final = await claimed(first, "final", "r4", 1000);

      const terminal = await first.settle({
        lease: final.lease,
        at: 2000,
        outcome: { status: "failed", error: failure, retry: null },
      });

      assert(
        terminal.status === "applied" &&
          terminal.job.lifecycle.state === "failed",
        "A failure that declined a retry was retried.",
      );
    },
  );

  register(
    "a retry that would start after the start deadline expires the job",
    async ({ first }) => {
      const base = createSubmission("expiring");

      await first.submit({
        ...base,
        policy: {
          ...base.policy,
          retry: { ...base.policy.retry, maxRetries: 3 },
        },
        timing: { at: 1000, delay: 0, notBefore: null, expires: 8000 },
      });

      const { lease } = await claimed(first, "expiring", "r", 1000);

      const result = await first.settle({
        lease,
        at: 5000,
        outcome: { status: "failed", error: failure, retry: 5000 },
      });

      assert(
        result.status === "applied" && result.job.lifecycle.state === "expired",
        "A retry was scheduled past the start deadline.",
      );
    },
  );

  register(
    "yields and deferrals never schedule work sooner than one second",
    async ({ first }) => {
      for (const id of ["now", "later", "soon", "far"]) {
        await first.submit(createSubmission(id));
      }

      const settle = async (id: string, outcome: Settlement) => {
        const { lease } = await claimed(first, id, id, 1000);

        return first.settle({ lease, at: 5000, outcome });
      };

      const immediate = await settle("now", { status: "yielded", delay: 0 });

      assert(
        immediate.status === "applied" &&
          immediate.job.lifecycle.state === "queued" &&
          immediate.job.timestamps.eligible === 6000 &&
          immediate.job.counts.yield === 1,
        "A zero-delay yield was not floored to one second.",
      );

      const later = await settle("later", { status: "yielded", delay: 5000 });

      assert(
        later.status === "applied" && later.job.timestamps.eligible === 10_000,
        "A yield delay was not honored.",
      );

      const soon = await settle("soon", {
        status: "deferred",
        reason: "waiting",
        until: 5100,
      });

      assert(
        soon.status === "applied" &&
          soon.job.lifecycle.state === "blocked" &&
          soon.job.timestamps.eligible === 6000,
        "A near deferral was not floored to one second.",
      );

      const far = await settle("far", {
        status: "deferred",
        reason: "waiting",
        until: 20_000,
      });

      assert(
        far.status === "applied" && far.job.timestamps.eligible === 20_000,
        "A deferral time was not honored.",
      );
    },
  );

  register(
    "succeeded, quarantined and interrupted settlements record their lifecycle",
    async ({ first }) => {
      for (const id of ["done", "bad", "stopped"]) {
        await first.submit(createSubmission(id));
      }

      const done = await claimed(first, "done", "done", 1000);

      const succeeded = await first.settle({
        lease: done.lease,
        at: 2000,
        outcome: { status: "succeeded", output: { kind: "json", value: 42 } },
      });

      assert(
        succeeded.status === "applied" &&
          succeeded.job.lifecycle.state === "succeeded" &&
          succeeded.job.lifecycle.output.kind === "json" &&
          succeeded.job.lifecycle.output.value === 42 &&
          succeeded.job.effect.outcome === "reported-complete" &&
          succeeded.job.timestamps.settled === 2000,
        "Success was not recorded with its output.",
      );

      const bad = await claimed(first, "bad", "bad", 1000);

      const quarantined = await first.settle({
        lease: bad.lease,
        at: 2000,
        outcome: { status: "quarantined", error: failure },
      });

      assert(
        quarantined.status === "applied" &&
          quarantined.job.lifecycle.state === "quarantined",
        "A contract failure was not quarantined.",
      );

      const stopped = await claimed(first, "stopped", "stopped", 1000);

      const interrupted = await first.settle({
        lease: stopped.lease,
        at: 5000,
        outcome: { status: "interrupted", stalled: false },
      });

      assert(
        interrupted.status === "applied" &&
          interrupted.job.lifecycle.state === "queued" &&
          interrupted.job.lifecycle.reason === "interruption-recovery" &&
          interrupted.job.timestamps.eligible === 6000 &&
          interrupted.job.counts.interruption === 1 &&
          interrupted.job.counts.noProgress === 0,
        "An observed interruption was not requeued without blame.",
      );
    },
  );

  register(
    "settling after the owner changed cancels or interrupts instead of applying the outcome",
    async ({ first }) => {
      const paused = { key: "paused", generation: "one" };
      const revoked = { key: "revoked", generation: "one" };

      await first.changeOwner({ owner: paused, action: "activate", at: 1000 });
      await first.changeOwner({ owner: revoked, action: "activate", at: 1000 });
      await first.submit(createSubmission("p", { owner: paused }));
      await first.submit(createSubmission("r", { owner: revoked }));

      const pausedRun = await claimed(first, "p", "p", 1000);
      const revokedRun = await claimed(first, "r", "r", 1000);

      await first.changeOwner({ owner: paused, action: "pause", at: 2000 });
      await first.changeOwner({ owner: revoked, action: "revoke", at: 2000 });

      const interrupted = await first.settle({
        lease: pausedRun.lease,
        at: 3000,
        outcome: success,
      });

      assert(
        interrupted.status === "applied" &&
          interrupted.job.lifecycle.state === "queued" &&
          interrupted.job.counts.interruption === 1,
        "A paused owner's success was applied.",
      );

      const cancelled = await first.settle({
        lease: revokedRun.lease,
        at: 3000,
        outcome: success,
      });

      assert(
        cancelled.status === "applied" &&
          cancelled.job.lifecycle.state === "cancelled" &&
          cancelled.job.lifecycle.reason === "owner-revoked",
        "A revoked owner's success was applied.",
      );
    },
  );

  register("cancellation reports what it did", async ({ first }) => {
    const status = async (id: string, task?: { id: string }) =>
      (
        await first.requestCancel({
          job: { id },
          ...(task === undefined ? {} : { task }),
          reason: "test",
          at: 2000,
        })
      ).status;

    assert((await status("nothing")) === "missing", "A missing job was found.");

    await first.submit(createSubmission("queued"));
    assert(
      (await status("queued")) === "cancelled-before-start",
      "A queued job was not cancelled before it started.",
    );
    assert(
      (await status("queued")) === "already-settled",
      "A cancelled job was cancelled twice.",
    );

    await first.submit(createSubmission("running"));
    await claimed(first, "running", "running", 1000);
    assert(
      (await status("running")) === "requested",
      "A running job was not asked to stop.",
    );
    assert(
      (await first.readJob("running"))?.lifecycle.state === "running",
      "Requesting cancellation settled a running job.",
    );

    await first.submit(createSubmission("continued"));

    const continued = await claimed(first, "continued", "continued", 1000);

    await first.authorizeInvocation({ lease: continued.lease, at: 1000 });
    await first.settle({
      lease: continued.lease,
      at: 1001,
      outcome: { status: "yielded", delay: 0 },
    });
    assert(
      (await status("continued")) === "cancelled-after-invocation",
      "Work that already ran was reported as never started.",
    );

    await first.submit(createSubmission("typed"));
    assert(
      (await rejection(() => status("typed", { id: "other" }))) ===
        "TASK_MISMATCH",
      "A handle of another task cancelled the job.",
    );
  });

  register(
    "settling after the owner was paused and resumed interrupts instead of applying the outcome",
    async ({ first }) => {
      const owner = { key: "account", generation: "one" };

      await first.changeOwner({ owner, action: "activate", at: 1000 });
      await first.submit(createSubmission("one", { owner }));

      const run = await claimed(first, "one", "a", 1000);

      await first.changeOwner({ owner, action: "pause", at: 2000 });
      await first.changeOwner({ owner, action: "resume", at: 2001 });

      const result = await first.settle({
        lease: run.lease,
        at: 3000,
        outcome: success,
      });

      assert(
        result.status === "applied" &&
          result.job.lifecycle.state === "queued" &&
          result.job.counts.interruption === 1 &&
          result.job.counts.noProgress === 0,
        "A success from before an owner pause and resume was applied.",
      );
    },
  );
};
