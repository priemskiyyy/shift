import type { Register } from "src/testing/types/Register";
import type { RawEnvelope } from "src/types/RawEnvelope";
import type { StoredJob } from "src/types/StoredJob";
import { createSubmission } from "src/testing/createSubmission";
import { assert } from "src/testing/utils/assert";
import { rejection } from "src/testing/utils/rejection";
import { fingerprint } from "src/utils/internal/json/fingerprint";

export const registerOtherTests = (register: Register) => {
  register(
    "migrating a deduplicated job moves its slot to the migrated input",
    async ({ first }) => {
      const input = { kind: "json", value: { page: 2 } } satisfies RawEnvelope;

      const dedupe: NonNullable<StoredJob["dedupe"]> = {
        scope: "work",
        key: "migrating",
        mode: "join-active",
        fingerprint: "before",
      };

      await first.submit(createSubmission("old", { dedupe }));

      const job = await first.readJob("old");

      if (job === null || job.payload.status !== "retained") {
        throw new Error("Missing fixture.");
      }

      const result = await first.migrateJob({
        job: { ...job, version: job.task.version },
        at: 1001,
        version: 2,
        input,
        checkpoint: job.payload.checkpoint,
        policy: job.policy,
        authority: null,
      });

      assert(
        result.status === "applied",
        "A deduplicated job did not migrate.",
      );
      assert(
        (await first.readJob("old"))?.task.version === 2,
        "The migrated version was not stored.",
      );

      const joined = await first.submit(
        createSubmission("again", {
          dedupe: { ...dedupe, fingerprint: fingerprint({ input }) },
        }),
      );

      assert(
        joined.status === "joined" && joined.job.id === "old",
        "The migrated input could not join its own job.",
      );
      assert(
        (await rejection(() =>
          first.submit(createSubmission("stale", { dedupe })),
        )) === "DEDUPE_CONFLICT",
        "The slot kept the fingerprint of the input from before the migration.",
      );
    },
  );
};
