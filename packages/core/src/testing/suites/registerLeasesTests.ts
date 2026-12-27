import type { Register } from "src/testing/types/Register";
import { createSubmission } from "src/testing/createSubmission";
import { assert } from "src/testing/utils/assert";
import { claimed } from "src/testing/utils/claimed";
import { claimRequest } from "src/testing/utils/claimRequest";
import { failure } from "src/testing/utils/failure";
import { rejection } from "src/testing/utils/rejection";
import { success } from "src/testing/utils/success";

export const registerLeasesTests = (register: Register) => {
  register(
    "stale executions cannot checkpoint or settle a replacement",
    async ({ first, second }) => {
      await first.submit(createSubmission("one"));

      const old = await claimed(first, "one", "old", 1000);

      assert(
        (await second.recover({ at: 61_001, limit: 32 })) === 1,
        "A dead lease was not recovered.",
      );

      // The replacement lease is current at every time below, so only its identity can refuse the old one.
      const replacement = await claimed(second, "one", "new", 62_002);

      const stale = await first.checkpoint({
        lease: old.lease,
        at: 62_003,
        revision: 0,
        checkpoint: { kind: "json", value: { page: 2 } },
      });

      assert(
        stale.status === "stale" && stale.reason === "replaced",
        "A replaced execution checkpointed.",
      );

      const completion = await first.settle({
        lease: old.lease,
        at: 62_004,
        outcome: success,
      });

      assert(
        completion.status === "stale" && completion.reason === "replaced",
        "A replaced execution settled.",
      );

      const current = await second.settle({
        lease: replacement.lease,
        at: 62_005,
        outcome: success,
      });

      assert(
        current.status === "applied" &&
          current.job.lifecycle.state === "succeeded",
        "The replacement lost its authority to the old execution.",
      );
    },
  );

  register(
    "three unobserved no-progress interruptions quarantine crash loops",
    async ({ first, second }) => {
      await first.submit(createSubmission("loop"));

      let at = 1000;

      for (let attempt = 0; attempt < 3; attempt += 1) {
        const job = await first.readJob("loop");

        if (job === null) {
          throw new Error("Missing fixture.");
        }

        const claimed = await first.claim(
          claimRequest(job, `crash-${attempt}`, at),
        );

        if (
          claimed.status !== "applied" ||
          claimed.job.lifecycle.state !== "running"
        ) {
          throw new Error("Recovery did not make the job claimable.");
        }

        await first.authorizeInvocation({
          lease: claimed.job.lifecycle.lease,
          at,
        });
        await first.checkpoint({
          lease: claimed.job.lifecycle.lease,
          at,
          revision: 0,
          checkpoint: { kind: "absent" },
        });
        at += 61_001;
        assert(
          (await second.recover({ at, limit: 10 })) === 1,
          "A dead lease was not recovered.",
        );
        at += 1001;
      }

      const job = await first.readJob("loop");

      assert(
        job?.lifecycle.state === "quarantined",
        "A crash loop did not quarantine.",
      );
      assert(
        job?.counts.noProgress === 3 && job.counts.failure === 0,
        "Interruption accounting consumed failure budget.",
      );
    },
  );

  register(
    "checkpoint progress resets no-progress recovery and stale revisions cannot overwrite it",
    async ({ first }) => {
      await first.submit(createSubmission("progress"));

      const job = await first.readJob("progress");

      if (job === null) {
        throw new Error("Missing fixture.");
      }

      const result = await first.claim(claimRequest(job, "writer"));

      if (
        result.status !== "applied" ||
        result.job.lifecycle.state !== "running"
      ) {
        throw new Error("Missing lease.");
      }

      const lease = result.job.lifecycle.lease;

      await first.checkpoint({
        lease,
        at: 1001,
        revision: 0,
        checkpoint: { kind: "json", value: { page: 2 } },
      });

      assert(
        (await rejection(() =>
          first.checkpoint({
            lease,
            at: 1002,
            revision: 0,
            checkpoint: { kind: "json", value: { page: 1 } },
          }),
        )) === "STALE_LEASE",
        "A stale checkpoint revision overwrote newer progress.",
      );
      assert(
        (await first.recover({ at: 61_001, limit: 10 })) === 1,
        "A dead lease was not recovered.",
      );

      const recovered = await first.readJob("progress");

      assert(
        recovered?.lifecycle.state === "queued" &&
          recovered.counts.interruption === 1,
        "Recovery did not requeue the interrupted job.",
      );
      assert(
        recovered?.counts.noProgress === 0,
        "Meaningful progress did not reset crash-loop accounting.",
      );
    },
  );

  register(
    "obsolete scheduler generations cannot admit native claims",
    async ({ first }) => {
      await first.submit(createSubmission("one"));

      const enabled = await first.changeSchedulerIntent({
        enabled: true,
        adapter: "test",
        signature: "v1",
      });

      await first.changeSchedulerIntent({
        enabled: false,
        adapter: "test",
        signature: "v1",
      });

      const job = await first.readJob("one");

      if (job === null) {
        throw new Error("Missing fixture.");
      }

      const claim = await first.claim({
        ...claimRequest(job, "native"),
        scheduler: enabled,
      });

      assert(
        claim.status === "blocked",
        "An obsolete native callback claimed work.",
      );
    },
  );

  register(
    "new registration options are adopted only for an enabled intent of the same adapter",
    async ({ first, second }) => {
      const update = { adapter: "test", signature: "v2" };

      const adopted = async (stored: { enabled: boolean; adapter: string }) => {
        const before = await first.changeSchedulerIntent({
          ...stored,
          signature: "v1",
        });

        const intent = await second.adoptRegistrationOptions(update);

        return intent.revision > before.revision;
      };

      assert(
        !(await adopted({ enabled: false, adapter: "test" })),
        "An update enabled a scheduler that the user had disabled.",
      );
      assert(
        !(await adopted({ enabled: true, adapter: "other" })),
        "An intent of another adapter was adopted.",
      );
      assert(
        await adopted({ enabled: true, adapter: "test" }),
        "New registration options were not adopted.",
      );

      const [, disabled] = await Promise.all([
        second.adoptRegistrationOptions({ ...update, signature: "v3" }),
        first.changeSchedulerIntent({ ...update, enabled: false }),
      ]);

      const stored = await second.readSchedulerIntent();

      assert(
        !stored.enabled && stored.revision === disabled.revision,
        "Adopting new registration options overwrote a disabled intent.",
      );
    },
  );

  register(
    "expired control lease owners cannot release a newer reconciliation",
    async ({ first, second }) => {
      const older = await first.acquireControlLease({
        holder: "older",
        at: 1000,
        duration: 1000,
      });

      assert(
        (await second.acquireControlLease({
          holder: "blocked",
          at: 1001,
          duration: 1000,
        })) === null,
        "A live control lease was stolen.",
      );

      const newer = await second.acquireControlLease({
        holder: "newer",
        at: 2001,
        duration: 1000,
      });

      if (older === null || newer === null) {
        throw new Error("Missing control lease.");
      }

      assert(newer.fence > older.fence, "The control fence did not advance.");
      await first.releaseControlLease(older);
      assert(
        (await first.acquireControlLease({
          holder: "third",
          at: 2002,
          duration: 1000,
        })) === null,
        "An obsolete release cleared a new lease.",
      );
      await second.releaseControlLease(newer);
      assert(
        (await first.acquireControlLease({
          holder: "third",
          at: 2003,
          duration: 1000,
        })) !== null,
        "Current release failed.",
      );
    },
  );

  register(
    "an interrupted run gives its job back after its lease ended, and every other outcome stays refused",
    async ({ first, second }) => {
      await first.submit(createSubmission("slept"));

      const { lease } = await claimed(first, "slept", "sleeper", 1000);
      const late = await first.settle({ lease, at: 61_000, outcome: success });

      assert(
        late.status === "stale" && late.reason === "expired",
        "An expired execution settled with a success.",
      );

      const returned = await first.settle({
        lease,
        at: 61_000,
        outcome: { status: "interrupted", stalled: false },
      });

      assert(
        returned.status === "applied" &&
          returned.job.lifecycle.state === "queued" &&
          returned.job.counts.interruption === 1 &&
          returned.job.counts.noProgress === 0,
        "A run that slept past its lease was blamed for it.",
      );

      const next = await claimed(second, "slept", "next", 62_000);

      const twice = await first.settle({
        lease,
        at: 62_001,
        outcome: { status: "interrupted", stalled: false },
      });

      assert(
        twice.status === "stale" && twice.reason === "replaced",
        "An interrupted run took the job from its next one.",
      );
      assert(
        (
          await second.settle({
            lease: next.lease,
            at: 62_002,
            outcome: success,
          })
        ).status === "applied",
        "The next run lost its job.",
      );
    },
  );

  register(
    "after the clock was set back a dead lease ends one lease later, and a living run keeps its job",
    async ({ first, second }) => {
      const before = 1_000_000_000;

      await first.submit(createSubmission("dead"));
      await first.submit(createSubmission("alive"));
      await claimed(first, "dead", "dead", before);

      const { lease } = await claimed(first, "alive", "alive", before);

      assert(
        (await second.recover({ at: 1000, limit: 32 })) === 0,
        "A lease was taken away because the clock was set back.",
      );

      const renewed = await first.renew({
        lease,
        at: 16_000,
        duration: 60_000,
      });

      assert(
        renewed.status === "applied",
        "A living run lost its job because the clock was set back.",
      );
      assert(
        (await second.recover({ at: 60_999, limit: 32 })) === 0,
        "A lease ended early after the clock was set back.",
      );
      assert(
        (await second.recover({ at: 61_000, limit: 32 })) === 1 &&
          (await second.readJob("dead"))?.lifecycle.state === "queued" &&
          (await second.readJob("alive"))?.lifecycle.state === "running",
        "A dead lease from before the clock was set back holds its job.",
      );
    },
  );

  register(
    "a recovery leaves a lease alone that no clock has lengthened",
    async ({ first, second }) => {
      await first.submit(createSubmission("one"));

      const { job } = await claimed(first, "one", "a", 1000);

      await second.recover({ at: 1000, limit: 32 });
      assert(
        (await second.readJob("one"))?.revision === job.revision,
        "A recovery wrote a lease that is as long as it may be.",
      );
    },
  );

  register(
    "renewal extends the lease and recovery waits for the extended expiry",
    async ({ first, second }) => {
      await first.submit(createSubmission("one"));

      const { lease } = await claimed(first, "one", "a", 1000);

      const renewed = await first.renew({
        lease,
        at: 30_000,
        duration: 60_000,
      });

      assert(
        renewed.status === "applied" &&
          renewed.job.lifecycle.lease.expires === 90_000,
        "Renewal did not extend the lease.",
      );
      assert(
        (await second.recover({ at: 61_001, limit: 10 })) === 0,
        "Recovery ignored a renewed lease.",
      );
      assert(
        (await first.readJob("one"))?.lifecycle.state === "running",
        "A renewed job stopped running.",
      );
      assert(
        (await second.recover({ at: 90_001, limit: 10 })) === 1,
        "The extended lease never expired.",
      );
    },
  );

  register(
    "a lease that expired without recovery stops occupying capacity",
    async ({ first, second }) => {
      for (const id of ["a", "b", "c"]) {
        await first.submit(createSubmission(id));
      }

      await claimed(first, "a", "a", 1000);
      await claimed(second, "b", "b", 1000);

      const job = await first.readJob("c");

      if (job === null) {
        throw new Error("Missing fixture.");
      }

      const full = await first.claim(claimRequest(job, "c", 1000));

      assert(
        full.status === "blocked" && full.reason === "namespace-concurrency",
        "Two live leases did not fill the namespace.",
      );
      assert(
        (await first.claim(claimRequest(job, "c", 61_001))).status ===
          "applied",
        "Expired leases still held namespace capacity.",
      );
    },
  );

  register(
    "recovery honors owner changes before the lease expires",
    async ({ first, second }) => {
      const changed = { key: "changed", generation: "one" };
      const revoked = { key: "revoked", generation: "one" };
      const paused = { key: "paused", generation: "one" };

      for (const owner of [changed, revoked, paused]) {
        await first.changeOwner({ owner, action: "activate", at: 1000 });
      }

      await first.submit(createSubmission("changed", { owner: changed }));
      await first.submit(createSubmission("revoked", { owner: revoked }));
      await claimed(first, "changed", "changed", 1000);
      await claimed(first, "revoked", "revoked", 1000);

      await first.changeOwner({ owner: changed, action: "pause", at: 2000 });
      await first.changeOwner({ owner: changed, action: "resume", at: 2001 });
      await first.changeOwner({ owner: revoked, action: "revoke", at: 2000 });

      // Both leases are still valid, so only the owner's state can trigger recovery.
      assert(
        (await second.recover({ at: 3000, limit: 10 })) === 2,
        "Recovery skipped jobs whose owner changed.",
      );

      const interrupted = await first.readJob("changed");

      assert(
        interrupted?.lifecycle.state === "queued" &&
          interrupted.counts.interruption === 1,
        "A job whose owner generation changed kept running.",
      );

      const cancelled = await first.readJob("revoked");

      assert(
        cancelled?.lifecycle.state === "cancelled" &&
          cancelled.lifecycle.reason === "owner-revoked",
        "A job whose owner was revoked kept running.",
      );

      await first.submit(createSubmission("paused", { owner: paused }));
      await claimed(first, "paused", "paused", 3001);
      await first.changeOwner({ owner: paused, action: "pause", at: 3002 });
      assert(
        (await second.recover({ at: 3003, limit: 10 })) === 1,
        "Recovery skipped a job whose owner paused.",
      );
    },
  );

  register(
    "progress saved by an earlier claim does not excuse later stalled claims",
    async ({ first, second }) => {
      await first.submit(createSubmission("loop"));

      let at = 1000;

      for (let attempt = 0; attempt < 4; attempt += 1) {
        const job = await first.readJob("loop");

        if (job === null) {
          throw new Error("Missing fixture.");
        }

        const run = await first.claim(claimRequest(job, `run-${attempt}`, at));

        if (run.status !== "applied" || run.job.lifecycle.state !== "running") {
          throw new Error("The job was not claimable.");
        }

        await first.authorizeInvocation({ lease: run.job.lifecycle.lease, at });

        if (attempt === 0) {
          // Only the first claim saves anything.
          await first.checkpoint({
            lease: run.job.lifecycle.lease,
            at,
            revision: 0,
            checkpoint: { kind: "json", value: { page: 2 } },
          });
        }

        at += 61_001;
        await second.recover({ at, limit: 10 });
        at += 1001;
      }

      const job = await first.readJob("loop");

      assert(
        job?.lifecycle.state === "quarantined" && job.counts.noProgress === 3,
        "Old progress hid a crash loop.",
      );
    },
  );

  register(
    "failed and deferred settlements reset the no-progress count",
    async ({ first, second }) => {
      const base = createSubmission("flaky");

      await first.submit({
        ...base,
        policy: {
          ...base.policy,
          retry: { ...base.policy.retry, maxRetries: 3 },
        },
      });
      await first.submit(createSubmission("deferred"));

      const strike = async (id: string, at: number) => {
        const run = await claimed(first, id, `strike-${at}`, at);

        await first.authorizeInvocation({ lease: run.lease, at });
        await second.recover({ at: at + 61_001, limit: 10 });
      };

      for (const id of ["flaky", "deferred"]) {
        await strike(id, 1000);
        await strike(id, 63_002);
        assert(
          (await first.readJob(id))?.counts.noProgress === 2,
          "Two stalled claims were not counted.",
        );
      }

      const failing = await claimed(first, "flaky", "failing", 200_000);

      const failed = await first.settle({
        lease: failing.lease,
        at: 200_001,
        outcome: { status: "failed", error: failure, retry: 1000 },
      });

      assert(
        failed.status === "applied" && failed.job.counts.noProgress === 0,
        "A failed settlement kept the crash-loop strikes.",
      );

      const waiting = await claimed(first, "deferred", "waiting", 200_000);

      const deferred = await first.settle({
        lease: waiting.lease,
        at: 200_001,
        outcome: { status: "deferred", reason: "waiting", until: 300_000 },
      });

      assert(
        deferred.status === "applied" && deferred.job.counts.noProgress === 0,
        "A deferral kept the crash-loop strikes.",
      );
    },
  );

  register(
    "a lease stops occupying capacity and becomes recoverable at the instant it expires",
    async ({ first, second }) => {
      for (const id of ["a", "b", "c"]) {
        await first.submit(createSubmission(id));
      }

      await claimed(first, "a", "a", 1000);
      await claimed(second, "b", "b", 1000);

      const job = await first.readJob("c");

      if (job === null) {
        throw new Error("Missing fixture.");
      }

      assert(
        (await first.claim(claimRequest(job, "c", 60_999))).status ===
          "blocked",
        "A live lease did not hold capacity.",
      );
      assert(
        (await first.claim(claimRequest(job, "c", 61_000))).status ===
          "applied",
        "A lease still held capacity at its expiry instant.",
      );
      assert(
        (await second.recover({ at: 61_000, limit: 10 })) === 2,
        "Recovery ignored leases that expire at this instant.",
      );
    },
  );

  register(
    "authority checks refuse an obsolete scheduler generation on every execution command",
    async ({ first }) => {
      const intent = await first.changeSchedulerIntent({
        enabled: true,
        adapter: "native",
        signature: "",
      });

      await first.submit(createSubmission("one"));

      const job = await first.readJob("one");

      if (job === null) {
        throw new Error("Missing fixture.");
      }

      const scheduler = { adapter: "native", revision: intent.revision };

      const run = await first.claim({
        ...claimRequest(job, "native"),
        scheduler,
      });

      if (run.status !== "applied" || run.job.lifecycle.state !== "running") {
        throw new Error("Claim failed.");
      }

      await first.changeSchedulerIntent({
        enabled: false,
        adapter: "native",
        signature: "",
      });

      const stale = await first.authorizeInvocation({
        lease: run.job.lifecycle.lease,
        at: 1001,
        scheduler,
      });

      assert(
        stale.status === "stale" && stale.reason === "scheduling-disabled",
        "A disabled scheduler generation authorized an invocation.",
      );
      assert(
        (
          await first.renew({
            lease: run.job.lifecycle.lease,
            at: 1002,
            duration: 1000,
            scheduler,
          })
        ).status === "stale",
        "A disabled scheduler generation renewed a lease.",
      );
    },
  );
};
