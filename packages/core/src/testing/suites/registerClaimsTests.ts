import type { Register } from "src/testing/types/Register";
import { createSubmission } from "src/testing/createSubmission";
import { assert } from "src/testing/utils/assert";
import { claimed } from "src/testing/utils/claimed";
import { claimRequest } from "src/testing/utils/claimRequest";
import { failure } from "src/testing/utils/failure";
import { rejection } from "src/testing/utils/rejection";
import { success } from "src/testing/utils/success";

export const registerClaimsTests = (register: Register) => {
  register(
    "independent sessions cannot both claim one revision",
    async ({ first, second }) => {
      await first.submit(createSubmission("one"));

      const job = await first.readJob("one");

      if (job === null) {
        throw new Error("Accepted job disappeared.");
      }

      const results = await Promise.all([
        first.claim(claimRequest(job, "a")),
        second.claim(claimRequest(job, "b")),
      ]);

      assert(
        results.filter((result) => result.status === "applied").length === 1,
        "Two valid claims were admitted.",
      );
    },
  );

  register(
    "the namespace concurrency limit is enforced atomically",
    async ({ first, second }) => {
      await first.submit(createSubmission("a"));
      await first.submit(createSubmission("b"));
      await first.submit(createSubmission("c"));

      const [a, b, c] = await Promise.all([
        first.readJob("a"),
        second.readJob("b"),
        first.readJob("c"),
      ]);

      if (a === null || b === null || c === null) {
        throw new Error("Missing fixture.");
      }

      const raced = await Promise.all([
        first.claim(claimRequest(a, "a")),
        second.claim(claimRequest(b, "b")),
        first.claim(claimRequest(c, "c")),
      ]);

      assert(
        raced.filter((result) => result.status === "applied").length === 2,
        "Namespace concurrency admitted more leases than its limit.",
      );
    },
  );

  register(
    "expired starts consume no invocation and retain a not-started effect",
    async ({ first }) => {
      await first.submit(
        createSubmission("late", {
          timing: { at: 1000, delay: 0, notBefore: null, expires: 1001 },
        }),
      );

      const job = await first.readJob("late");

      if (job === null) {
        throw new Error("Missing fixture.");
      }

      await first.claim(claimRequest(job, "late", 1002));

      const expired = await first.readJob("late");

      assert(
        expired?.lifecycle.state === "expired",
        "Missed start deadline remained runnable.",
      );
      assert(
        expired?.counts.execution === 0 &&
          expired.effect.outcome === "not-started",
        "A never-invoked job claimed an uncertain effect.",
      );
    },
  );

  register(
    "every eighth claim selects old work while cursor scanning passes blocked prefixes",
    async ({ first }) => {
      const low = createSubmission("old");

      await first.submit({ ...low, policy: { ...low.policy, priority: -5 } });

      for (let index = 0; index < 9; index += 1) {
        const request = createSubmission(`priority-${index}`);

        await first.submit({
          ...request,
          policy: { ...request.policy, priority: 5 },
        });
      }

      for (let index = 0; index < 8; index += 1) {
        const page = await first.queryCandidates({ at: 1000, limit: 1 });
        const job = page.jobs[0];

        if (job === undefined) {
          throw new Error("The candidate scan skipped runnable work.");
        }

        if (index === 7) {
          assert(job.id === "old", "Priority traffic starved the oldest job.");
        }

        const claimed = await first.claim(claimRequest(job, `runner-${index}`));

        if (
          claimed.status !== "applied" ||
          claimed.job.lifecycle.state !== "running"
        ) {
          throw new Error("Claim failed.");
        }

        await first.settle({
          lease: claimed.job.lifecycle.lease,
          at: 1001,
          outcome: { status: "succeeded", output: { kind: "absent" } },
        });
      }
    },
  );

  register(
    "an invocation at or after the start deadline is refused and consumes nothing",
    async ({ first }) => {
      const timing = { at: 1000, delay: 0, notBefore: null, expires: 2000 };

      await first.submit(createSubmission("late", { timing }));
      await first.submit(createSubmission("ontime", { timing }));

      const late = await claimed(first, "late", "late", 1000);

      const refused = await first.authorizeInvocation({
        lease: late.lease,
        at: 2000,
      });

      assert(
        refused.status === "blocked" && refused.reason === "expired",
        "An invocation was authorized at its start deadline.",
      );

      const expired = await first.readJob("late");

      assert(
        expired?.lifecycle.state === "expired" &&
          expired.counts.execution === 0 &&
          expired.effect.outcome === "not-started",
        "A refused invocation consumed an execution.",
      );
      assert(
        (await first.authorizeInvocation({ lease: late.lease, at: 2000 }))
          .status === "stale",
        "An expired job authorized a second invocation.",
      );

      const ontime = await claimed(first, "ontime", "ontime", 1000);

      const allowed = await first.authorizeInvocation({
        lease: ontime.lease,
        at: 1999,
      });

      assert(
        allowed.status === "applied" && allowed.job.counts.execution === 1,
        "An invocation before the deadline was refused.",
      );
      assert(
        (await rejection(() =>
          first.authorizeInvocation({ lease: ontime.lease, at: 1999 }),
        )) === "STALE_LEASE",
        "An executing claim authorized a second invocation.",
      );
    },
  );

  register("a claim names why the job cannot start", async ({ first }) => {
    await first.submit(
      createSubmission("later", {
        timing: { at: 1000, delay: 5000, notBefore: null, expires: null },
      }),
    );
    await first.submit(createSubmission("typed"));
    await first.submit(createSubmission("busy"));

    const later = await first.readJob("later");
    const typed = await first.readJob("typed");

    if (later === null || typed === null) {
      throw new Error("Missing fixture.");
    }

    const delayed = await first.claim(claimRequest(later, "later", 1000));

    assert(
      delayed.status === "blocked" && delayed.reason === "delayed",
      "A delayed job was claimed.",
    );

    const incompatible = await first.claim({
      ...claimRequest(typed, "typed"),
      task: { ...typed.task, version: 2 },
    });

    assert(
      incompatible.status === "blocked" &&
        incompatible.reason === "compatibility",
      "A claim for another task version was admitted.",
    );

    const outdated = await first.claim({
      ...claimRequest(typed, "typed"),
      job: { id: typed.id, revision: typed.revision + 1 },
    });

    assert(
      outdated.status === "stale" && outdated.reason === "revision",
      "A claim for another revision was admitted.",
    );

    const busy = await claimed(first, "busy", "busy", 1000);

    const running = await first.claim({
      ...claimRequest(busy.job, "other", 1000),
    });

    assert(
      running.status === "blocked" && running.reason === "state",
      "A running job was claimed twice.",
    );
  });

  register(
    "a claim for a paused or revoked owner is refused, and revocation cancels the job",
    async ({ first }) => {
      const paused = { key: "paused", generation: "one" };
      const revoked = { key: "revoked", generation: "one" };

      await first.changeOwner({ owner: paused, action: "activate", at: 1000 });
      await first.changeOwner({ owner: revoked, action: "activate", at: 1000 });
      await first.submit(createSubmission("p", { owner: paused }));
      await first.submit(createSubmission("r", { owner: revoked }));
      await first.changeOwner({ owner: paused, action: "pause", at: 1001 });
      await first.changeOwner({ owner: revoked, action: "revoke", at: 1001 });

      const pausedJob = await first.readJob("p");
      const revokedJob = await first.readJob("r");

      if (pausedJob === null || revokedJob === null) {
        throw new Error("Missing fixture.");
      }

      const inactive = await first.claim(claimRequest(pausedJob, "p", 1002));

      assert(
        inactive.status === "blocked" && inactive.reason === "owner-inactive",
        "A paused owner's job was claimed.",
      );
      assert(
        (await first.readJob("p"))?.lifecycle.state === "queued",
        "A paused owner's job was settled by a claim.",
      );

      const gone = await first.claim(claimRequest(revokedJob, "r", 1002));

      assert(
        gone.status === "blocked" && gone.reason === "owner-revoked",
        "A revoked owner's job was claimed.",
      );

      const cancelled = await first.readJob("r");

      assert(
        cancelled?.lifecycle.state === "cancelled" &&
          cancelled.lifecycle.reason === "owner-revoked",
        "A revoked owner's job stayed queued.",
      );
    },
  );

  register(
    "a priority claim yields to the oldest-first refresh on every eighth claim",
    async ({ first }) => {
      for (let index = 0; index < 7; index += 1) {
        const id = `warm-${index}`;

        await first.submit(createSubmission(id));

        const { lease } = await claimed(first, id, id, 1000);

        await first.settle({ lease, at: 1001, outcome: success });
      }

      await first.submit(createSubmission("eighth"));

      const job = await first.readJob("eighth");

      if (job === null) {
        throw new Error("Missing fixture.");
      }

      const priority = await first.claim({
        ...claimRequest(job, "priority", 1002),
        order: "priority",
      });

      assert(
        priority.status === "blocked" && priority.reason === "fairness-refresh",
        "A priority claim was admitted on the refresh turn.",
      );
      assert(
        (
          await first.claim({
            ...claimRequest(job, "oldest", 1002),
            order: "oldest",
          })
        ).status === "applied",
        "An oldest-first claim was refused on the refresh turn.",
      );
    },
  );

  register(
    "a claim at the start deadline expires the job and a retry landing on it expires too",
    async ({ first }) => {
      await first.submit(
        createSubmission("late", {
          timing: { at: 1000, delay: 0, notBefore: null, expires: 2000 },
        }),
      );

      const base = createSubmission("retry");

      await first.submit({
        ...base,
        policy: {
          ...base.policy,
          retry: { ...base.policy.retry, maxRetries: 3 },
        },
        timing: { at: 1000, delay: 0, notBefore: null, expires: 8000 },
      });

      const late = await first.readJob("late");

      if (late === null) {
        throw new Error("Missing fixture.");
      }

      const refused = await first.claim(claimRequest(late, "late", 2000));

      assert(
        refused.status === "blocked" && refused.reason === "expired",
        "A claim at the start deadline was admitted.",
      );

      const { lease } = await claimed(first, "retry", "retry", 1000);

      const result = await first.settle({
        lease,
        at: 5000,
        outcome: { status: "failed", error: failure, retry: 3000 },
      });

      assert(
        result.status === "applied" && result.job.lifecycle.state === "expired",
        "A retry that starts at the start deadline was queued.",
      );
    },
  );
};
