import type { Register } from "src/testing/types/Register";
import type { RawEnvelope } from "src/types/RawEnvelope";
import { createSubmission } from "src/testing/createSubmission";
import { assert } from "src/testing/utils/assert";
import { claimed } from "src/testing/utils/claimed";

export const registerMaintenanceTests = (register: Register) => {
  register(
    "migration compares row and owner revisions after its callback",
    async ({ first, second }) => {
      const owner = { key: "account", generation: "one" };

      await first.changeOwner({ owner, action: "activate", at: 1000 });
      await first.submit(createSubmission("old", { owner }));

      const job = await first.readJob("old");
      const authority = await first.readOwner(owner);

      if (job === null || job.payload.status !== "retained") {
        throw new Error("Missing fixture.");
      }

      await second.changeOwner({ owner, action: "pause", at: 1001 });
      await second.changeOwner({ owner, action: "resume", at: 1002 });

      const result = await first.migrateJob({
        job: { ...job, version: job.task.version },
        at: 1003,
        version: 2,
        input: job.payload.input,
        checkpoint: job.payload.checkpoint,
        policy: job.policy,
        authority,
      });

      assert(
        result.status === "stale",
        "Migration crossed an owner revision boundary.",
      );
      assert(
        (await first.readJob("old"))?.task.version === 1,
        "A stale migration rewrote the version.",
      );
    },
  );

  register(
    "pruning advances beyond earlier tombstones while receipts stay recoverable",
    async ({ first }) => {
      for (const id of ["a", "b", "c"]) {
        await first.submit(createSubmission(id));
        await first.requestCancel({ job: { id }, at: 1001, reason: "test" });
      }

      assert(
        (await first.prune({ before: 1002, limit: 1, at: 2000 })).pruned === 1,
        "First payload was not pruned.",
      );
      assert(
        (await first.prune({ before: 1002, limit: 1, at: 2000 })).pruned === 1,
        "A tombstone starved later pruning.",
      );
      assert(
        (await first.prune({ before: 1002, limit: 1, at: 2000 })).pruned === 1,
        "The last payload was not pruned.",
      );
      assert(
        (await first.submit(createSubmission("a"))).status === "recovered",
        "Pruning lost a submission receipt.",
      );

      const tombstone = await first.readJob("a");

      assert(
        tombstone?.timestamps.settled === 1001,
        "Pruning changed the original settlement time.",
      );
      assert(
        tombstone?.timestamps.updated === 2000,
        "Pruning used the retention cutoff as the update time.",
      );
      assert(
        tombstone?.payload.status === "pruned" && tombstone.payload.at === 2000,
        "Pruning did not record the maintenance time.",
      );
    },
  );

  register(
    "pruning drops a succeeded job's output but keeps its identity and receipt",
    async ({ first }) => {
      await first.submit(createSubmission("done"));

      const { lease } = await claimed(first, "done", "done", 1000);

      await first.settle({
        lease,
        at: 1001,
        outcome: {
          status: "succeeded",
          output: { kind: "json", value: { secret: 1 } },
        },
      });
      assert(
        (await first.prune({ before: 1002, limit: 10, at: 2000 })).pruned === 1,
        "A settled job was not pruned.",
      );

      const pruned = await first.readJob("done");

      assert(
        pruned?.lifecycle.state === "succeeded" &&
          pruned.lifecycle.output.kind === "absent" &&
          pruned.payload.status === "pruned",
        "Pruning kept the output of a succeeded job.",
      );
      assert(
        (await first.submit(createSubmission("done"))).status === "recovered",
        "Pruning lost the submission receipt.",
      );
    },
  );

  register(
    "migration and quarantine refuse a stale revision and a running job",
    async ({ first }) => {
      await first.submit(createSubmission("one"));

      const job = await first.readJob("one");

      if (job === null) {
        throw new Error("Missing fixture.");
      }

      const stale = await first.quarantine({
        job: { id: job.id, revision: job.revision + 1 },
        at: 1001,
        code: "MIGRATION_FAILED",
      });

      assert(
        stale.status === "stale" && stale.reason === "revision",
        "A stale revision was quarantined.",
      );

      const absent: RawEnvelope = { kind: "absent" };

      const move = (revision: number) => ({
        job: { id: job.id, revision, version: job.task.version },
        at: 1001,
        version: 2,
        input: job.payload.status === "retained" ? job.payload.input : absent,
        checkpoint: absent,
        policy: job.policy,
        authority: null,
      });

      const outdated = await first.migrateJob(move(job.revision + 1));

      assert(
        outdated.status === "stale" && outdated.reason === "revision",
        "A stale revision was migrated.",
      );

      const run = await claimed(first, "one", "a", 1000);

      const blocked = await first.quarantine({
        job: { id: run.job.id, revision: run.job.revision },
        at: 1002,
        code: "MIGRATION_FAILED",
      });

      assert(
        blocked.status === "blocked" && blocked.reason === "state",
        "A running job was quarantined.",
      );

      const moved = await first.migrateJob(move(run.job.revision));

      assert(
        moved.status === "blocked" && moved.reason === "state",
        "A running job was migrated.",
      );
    },
  );

  register("closing twice shares one closure", async ({ first }) => {
    const once = first.close();

    assert(first.close() === once, "A second close started another closure.");
    await once;
  });
};
