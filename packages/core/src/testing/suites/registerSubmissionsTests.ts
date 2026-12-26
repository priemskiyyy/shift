import type { Register } from "src/testing/types/Register";
import type { JsonValue } from "src/types/JsonValue";
import type { StoredJob } from "src/types/StoredJob";
import { createSubmission } from "src/testing/createSubmission";
import { assert } from "src/testing/utils/assert";
import { claimed } from "src/testing/utils/claimed";
import { claimRequest } from "src/testing/utils/claimRequest";
import { rejection } from "src/testing/utils/rejection";
import { canonicalJson } from "src/utils/internal/json/canonicalJson";

export const registerSubmissionsTests = (register: Register) => {
  register(
    "repeated concurrent submissions recover one committed identity",
    async ({ first, second }) => {
      const request = createSubmission("one");

      const results = await Promise.all([
        first.submit(request),
        second.submit({ ...request, job: { id: "other" } }),
      ]);

      assert(
        new Set(results.map((result) => result.job.id)).size === 1,
        "A request produced two jobs.",
      );
      assert(
        (await first.queryJobs({ limit: 20, order: "oldest" })).length === 1,
        "A repeated request inserted another row.",
      );
    },
  );

  register(
    "a changed request conflicts without changing its job",
    async ({ first }) => {
      const request = createSubmission("one");

      await first.submit(request);

      assert(
        (await rejection(() =>
          first.submit({
            ...request,
            submission: { ...request.submission, fingerprint: "changed" },
          }),
        )) === "SUBMISSION_CONFLICT",
        "Changed immutable input was not a submission conflict.",
      );
      assert(
        (await first.queryJobs({ limit: 20, order: "oldest" })).length === 1,
        "Conflict mutated the queue.",
      );
    },
  );

  register(
    "join-pending releases its slot on first claim",
    async ({ first }) => {
      const dedupe = {
        scope: "work",
        key: "sync",
        mode: "join-pending",
        fingerprint: "operation",
      } satisfies NonNullable<StoredJob["dedupe"]>;

      await first.submit(createSubmission("a", { dedupe }));

      const joined = await first.submit(createSubmission("b", { dedupe }));

      assert(joined.job.id === "a", "Pending submissions failed to join.");

      const job = await first.readJob("a");

      if (job === null) {
        throw new Error("Accepted job disappeared.");
      }

      await first.claim(claimRequest(job, "runner"));

      const followup = await first.submit(createSubmission("c", { dedupe }));

      assert(
        followup.job.id === "c",
        "New invalidation joined already-claimed work.",
      );
    },
  );

  register(
    "active deduplication includes quarantine and releases only on terminal state",
    async ({ first }) => {
      const dedupe: NonNullable<StoredJob["dedupe"]> = {
        scope: "work",
        key: "active",
        mode: "join-active",
        fingerprint: "same",
      };

      await first.submit(createSubmission("a", { dedupe }));

      const job = await first.readJob("a");

      if (job === null) {
        throw new Error("Missing fixture.");
      }

      await first.quarantine({ job, at: 1001, code: "INVALID_INPUT" });
      assert(
        (await first.submit(createSubmission("b", { dedupe }))).job.id === "a",
        "Quarantined work lost its active slot.",
      );
      await first.requestCancel({ job, at: 1002, reason: "operator-reviewed" });
      assert(
        (await first.submit(createSubmission("c", { dedupe }))).job.id === "c",
        "Terminal work retained the dedupe slot.",
      );
    },
  );

  register(
    "stored JSON round-trips exactly through every read, including 64 KiB of mixed Unicode",
    async ({ first, second }) => {
      let nested: JsonValue = "leaf";

      for (let level = 0; level < 30; level += 1) {
        nested = [nested];
      }

      const value: JsonValue = {
        text: 'aé日😀\u0000 "\\\n'.repeat(2400),
        numbers: [0, -1, 1.5, 1e-7, Number.MAX_SAFE_INTEGER, -9007199254740991],
        flags: [true, false, null],
        empty: { "": [], " ": {} },
        nested,
      };

      const expected = canonicalJson(value);

      await first.submit(
        createSubmission("big", { input: { kind: "json", value } }),
      );

      const same = (job: StoredJob | null | undefined) =>
        job?.payload.status === "retained" &&
        job.payload.input.kind === "json" &&
        canonicalJson(job.payload.input.value) === expected;

      assert(same(await second.readJob("big")), "readJob changed the input.");
      assert(
        same((await second.queryJobs({ limit: 1, order: "oldest" }))[0]),
        "queryJobs changed the input.",
      );
      assert(
        same((await second.queryCandidates({ at: 1000, limit: 1 })).jobs[0]),
        "queryCandidates changed the input.",
      );

      const { lease } = await claimed(second, "big");

      await second.checkpoint({
        lease,
        at: 1001,
        revision: 0,
        checkpoint: { kind: "json", value },
      });

      const saved = await first.readJob("big");

      assert(
        saved?.payload.status === "retained" &&
          saved.payload.checkpoint.kind === "json" &&
          canonicalJson(saved.payload.checkpoint.value) === expected,
        "A checkpoint did not round-trip.",
      );
    },
  );

  register(
    "racing submissions from two sessions never exceed the namespace capacity",
    async ({ first, second }) => {
      const { capacity } = (await first.readNamespace()).configuration;

      for (let index = 1; index < capacity; index += 1) {
        await first.submit(createSubmission(`fill-${index}`));
      }

      const raced = await Promise.all(
        ["a", "b", "c", "d"].map((id, index) =>
          rejection(() =>
            (index % 2 === 0 ? first : second).submit(createSubmission(id)),
          ),
        ),
      );

      assert(
        raced.filter((code) => code === null).length === 1,
        "Racing submissions did not admit exactly one job into the last slot.",
      );
      assert(
        raced.filter((code) => code === "CAPACITY").length === 3,
        "A full queue did not refuse the rest as CAPACITY.",
      );
      assert(
        (await second.countPending()) === capacity,
        "The pending count disagrees with the capacity.",
      );
    },
  );

  register(
    "racing submissions with one dedupe key from two sessions create one job",
    async ({ first, second }) => {
      const dedupe = {
        scope: "work",
        key: "sync",
        mode: "join-pending",
        fingerprint: "operation",
      } satisfies NonNullable<StoredJob["dedupe"]>;

      const results = await Promise.all([
        first.submit(createSubmission("a", { dedupe })),
        second.submit(createSubmission("b", { dedupe })),
      ]);

      assert(
        results[0].job.id === results[1].job.id,
        "One dedupe key admitted two jobs.",
      );
      assert(
        (await first.queryJobs({ limit: 10, order: "oldest" })).length === 1,
        "A joined submission stored a second job.",
      );
    },
  );
};
