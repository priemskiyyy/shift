import type { Register } from "src/testing/types/Register";
import type { JobQuery } from "src/types/JobQuery";
import type { Settlement } from "src/types/Settlement";
import { createSubmission } from "src/testing/createSubmission";
import { assert } from "src/testing/utils/assert";
import { claimed } from "src/testing/utils/claimed";
import { claimRequest } from "src/testing/utils/claimRequest";
import { failure } from "src/testing/utils/failure";
import { success } from "src/testing/utils/success";

export const registerCandidatesTests = (register: Register) => {
  register(
    "queries return jobs in either creation order and page with the sequence cursor",
    async ({ first }) => {
      for (const id of ["a", "b", "c"]) {
        await first.submit(createSubmission(id));
      }

      const ids = (jobs: { id: string }[]) => jobs.map((job) => job.id).join();

      const newest = await first.queryJobs({ limit: 2, order: "newest" });
      const cursor = newest.at(-1)?.sequence;

      assert(
        ids(newest) === "c,b",
        "Newest order did not start at the latest job.",
      );
      assert(cursor !== undefined, "A full page must expose a cursor.");

      assert(
        ids(
          await first.queryJobs({ limit: 2, order: "newest", after: cursor }),
        ) === "a",
        "The newest-first cursor did not continue backwards.",
      );
      assert(
        ids(await first.queryJobs({ limit: 2, order: "oldest" })) === "a,b",
        "Oldest order did not start at the first job.",
      );
    },
  );

  register(
    "a candidate scan resumes after its cursor and restarts without one",
    async ({ first }) => {
      for (const id of ["a", "b", "c"]) {
        await first.submit(createSubmission(id));
      }

      const page = await first.queryCandidates({ at: 1000, limit: 1 });
      const again = await first.queryCandidates({ at: 1000, limit: 1 });

      assert(
        page.jobs[0]?.id === "a" && again.jobs[0]?.id === "a",
        "A scan without a cursor did not start from the best job.",
      );

      if (page.next === null) {
        throw new Error("A full page did not report a cursor.");
      }

      const resumed = await first.queryCandidates({
        at: 1000,
        limit: 1,
        after: { ...page.next, order: page.order },
      });

      assert(
        resumed.jobs[0]?.id === "b",
        "A scan did not resume after its cursor.",
      );
    },
  );

  register(
    "job queries filter by task, owner, state, payload and settlement time",
    async ({ first }) => {
      const owner = { key: "account", generation: "one" };
      const other = { key: "account-two", generation: "one" };

      await first.changeOwner({ owner, action: "activate", at: 1000 });
      await first.changeOwner({ owner: other, action: "activate", at: 1000 });
      await first.submit(createSubmission("plain"));
      await first.submit(
        createSubmission("typed", { task: { id: "other", version: 1 } }),
      );
      await first.submit(createSubmission("mine", { owner }));
      await first.submit(createSubmission("theirs", { owner: other }));
      await claimed(first, "plain");
      await first.requestCancel({
        job: { id: "typed" },
        reason: "test",
        at: 1001,
      });
      await first.prune({ before: 1001, limit: 10, at: 2000 });

      const ids = async (query: Partial<JobQuery>) =>
        (await first.queryJobs({ limit: 50, order: "oldest", ...query }))
          .map((job) => job.id)
          .join();

      assert(
        (await ids({ task: "other" })) === "typed",
        "The task filter failed.",
      );
      assert(
        (await ids({ task: "work" })) === "plain,mine,theirs",
        "The task filter included another task.",
      );
      assert((await ids({ owner })) === "mine", "The owner filter failed.");
      assert(
        (await ids({ states: ["running"] })) === "plain",
        "The state filter failed.",
      );
      assert(
        (await ids({ states: ["queued", "blocked"] })) === "mine,theirs",
        "The state filter did not accept several states.",
      );
      assert(
        (await ids({ states: [] })) === "",
        "An empty state filter matched.",
      );
      assert(
        (await ids({ payload: "pruned" })) === "typed",
        "The pruned payload filter failed.",
      );
      assert(
        (await ids({ payload: "retained" })) === "plain,mine,theirs",
        "The retained payload filter failed.",
      );
      assert(
        (await ids({ settled: { before: 1001 } })) === "typed",
        "The settlement filter failed.",
      );
      assert(
        (await ids({ settled: { before: 1000 } })) === "",
        "The settlement filter included unsettled work.",
      );
    },
  );

  register(
    "a scan drops a cursor from the other order and pages oldest-first without repeating",
    async ({ first }) => {
      const low = createSubmission("old");

      await first.submit({ ...low, policy: { ...low.policy, priority: -5 } });

      for (let index = 0; index < 8; index += 1) {
        const request = createSubmission(`p${index}`);

        await first.submit({
          ...request,
          policy: { ...request.policy, priority: 5 },
        });
      }

      const claimNext = async (index: number) => {
        const page = await first.queryCandidates({ at: 1000, limit: 1 });
        const job = page.jobs[0];

        if (job === undefined) {
          throw new Error("The scan skipped runnable work.");
        }

        const run = await first.claim(claimRequest(job, `r${index}`));

        if (run.status !== "applied" || run.job.lifecycle.state !== "running") {
          throw new Error("Claim failed.");
        }

        await first.settle({
          lease: run.job.lifecycle.lease,
          at: 1001,
          outcome: success,
        });

        return page;
      };

      for (let index = 0; index < 6; index += 1) {
        await claimNext(index);
      }

      // The seventh page is still priority order; its cursor must not leak into the oldest-first page after the seventh claim.
      const seventh = await claimNext(6);

      if (seventh.next === null) {
        throw new Error("A full page did not report a cursor.");
      }

      const flipped = await first.queryCandidates({
        at: 1000,
        limit: 1,
        after: { ...seventh.next, order: seventh.order },
      });

      assert(
        flipped.order === "oldest" && flipped.jobs[0]?.id === "old",
        "A priority cursor skipped work in an oldest-first scan.",
      );

      if (flipped.next === null) {
        throw new Error("A full oldest page did not report a cursor.");
      }

      const following = await first.queryCandidates({
        at: 1000,
        limit: 1,
        after: { ...flipped.next, order: flipped.order },
      });

      assert(
        following.order === "oldest" && following.jobs[0]?.id === "p7",
        "An oldest-first cursor repeated or skipped a job.",
      );
    },
  );

  register(
    "candidates order equal priorities by eligibility and continue past a cursor across priorities",
    async ({ first }) => {
      const submit = async (id: string, priority: number, delay: number) => {
        const request = createSubmission(id);

        await first.submit({
          ...request,
          policy: { ...request.policy, priority },
          timing: { ...request.timing, delay },
        });
      };

      // Sequence order is deliberately the reverse of the expected order.
      await submit("low", 0, 0);
      await submit("late-high", 5, 500);
      await submit("early-high", 5, 0);

      const ids = async (after?: {
        priority: number;
        eligible: number;
        sequence: number;
        order: "priority" | "oldest";
      }) => {
        const page = await first.queryCandidates({
          at: 2000,
          limit: 3,
          ...(after === undefined ? {} : { after }),
        });

        return page.jobs.map((job) => job.id).join();
      };

      assert(
        (await ids()) === "early-high,late-high,low",
        "Equal priorities were not ordered by eligibility.",
      );

      const page = await first.queryCandidates({ at: 2000, limit: 1 });

      if (page.next === null) {
        throw new Error("A full page did not report a cursor.");
      }

      assert(
        (await ids({ ...page.next, order: page.order })) === "late-high,low",
        "A cursor did not continue after the best job.",
      );

      const second = await first.queryCandidates({
        at: 2000,
        limit: 1,
        after: { ...page.next, order: page.order },
      });

      if (second.next === null) {
        throw new Error("A full page did not report a cursor.");
      }

      assert(
        (await ids({ ...second.next, order: second.order })) === "low",
        "A cursor did not continue to a lower priority.",
      );
    },
  );

  register(
    "a scan passes over the jobs of a paused owner and still finds those of a revoked one",
    async ({ first, second }) => {
      const paused = { key: "account", generation: "paused" };
      const revoked = { key: "account-two", generation: "revoked" };

      for (const owner of [paused, revoked]) {
        await first.changeOwner({ owner, action: "activate", at: 1000 });
      }

      await first.submit(createSubmission("held", { owner: paused }));
      await first.submit(createSubmission("over", { owner: revoked }));
      await first.submit(createSubmission("free"));
      await first.changeOwner({ owner: paused, action: "pause", at: 1001 });
      await first.changeOwner({ owner: revoked, action: "revoke", at: 1001 });

      const scan = async () => {
        const ids: string[] = [];
        let page = await second.queryCandidates({ at: 2000, limit: 1 });

        while (page.next !== null) {
          ids.push(...page.jobs.map((job) => job.id));
          page = await second.queryCandidates({
            at: 2000,
            limit: 1,
            after: { ...page.next, order: page.order },
          });
        }

        return ids.join();
      };

      assert(
        (await scan()) === "over,free",
        "A scan returned a job of a paused owner, or missed one of a revoked owner.",
      );

      await first.changeOwner({ owner: paused, action: "resume", at: 1002 });
      assert(
        (await scan()) === "held,over,free",
        "A scan missed a job of an owner who came back.",
      );
    },
  );

  register("pending counts quarantined work", async ({ first }) => {
    await first.submit(createSubmission("bad"));
    await first.submit(createSubmission("good"));

    const run = await claimed(first, "bad", "bad", 1000);

    await first.settle({
      lease: run.lease,
      at: 1001,
      outcome: { status: "quarantined", error: failure },
    });
    assert(
      (await first.countPending()) === 2,
      "Quarantined work stopped counting against capacity.",
    );
  });

  register(
    "oldest-first queries continue after a cursor without repeating a job",
    async ({ first }) => {
      for (const id of ["a", "b", "c"]) {
        await first.submit(createSubmission(id));
      }

      const page = await first.queryJobs({ limit: 2, order: "oldest" });
      const cursor = page.at(-1)?.sequence;

      assert(cursor !== undefined, "A full page must expose a cursor.");
      assert(
        (await first.queryJobs({ limit: 2, order: "oldest", after: cursor }))
          .map((job) => job.id)
          .join() === "c",
        "The oldest-first cursor repeated or skipped a job.",
      );
    },
  );

  register(
    "yielded and deferred jobs become candidates when their stored time arrives, and count as pending meanwhile",
    async ({ first, second }) => {
      for (const id of ["yielded", "deferred", "running"]) {
        await first.submit(createSubmission(id));
      }

      const settle = async (id: string, outcome: Settlement) => {
        const { lease } = await claimed(first, id, id, 1000);

        await first.settle({ lease, at: 5000, outcome });
      };

      await settle("yielded", { status: "yielded", delay: 5000 });
      await settle("deferred", {
        status: "deferred",
        reason: "waiting",
        until: 20_000,
      });
      await claimed(first, "running", "running", 5000);

      const ids = async (at: number) =>
        (await second.queryCandidates({ at, limit: 10 })).jobs
          .map((job) => job.id)
          .sort()
          .join();

      assert(
        (await ids(9999)) === "",
        "A rescheduled job was a candidate before its stored time.",
      );
      assert(
        (await ids(10_000)) === "yielded",
        "A yielded job was not a candidate at its stored time.",
      );
      assert(
        (await ids(20_000)) === "deferred,yielded",
        "A deferred job was not a candidate when its deferral ended.",
      );
      assert(
        (await second.countPending()) === 3,
        "Running, queued and deferred jobs were not all pending.",
      );
    },
  );

  register(
    "an owner query matches one generation, not every generation of the key",
    async ({ first }) => {
      const older = { key: "account", generation: "older" };
      const newer = { key: "account", generation: "newer" };

      await first.changeOwner({ owner: older, action: "activate", at: 1000 });
      await first.submit(createSubmission("old", { owner: older }));
      await first.changeOwner({ owner: older, action: "revoke", at: 1001 });
      await first.changeOwner({ owner: newer, action: "activate", at: 1002 });
      await first.submit(createSubmission("new", { owner: newer }));

      assert(
        (await first.queryJobs({ owner: newer, limit: 10, order: "oldest" }))
          .map((job) => job.id)
          .join() === "new",
        "An owner query returned another generation's jobs.",
      );
    },
  );
};
