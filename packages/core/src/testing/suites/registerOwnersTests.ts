import type { Register } from "src/testing/types/Register";
import { createSubmission } from "src/testing/createSubmission";
import { assert } from "src/testing/utils/assert";
import { claimed } from "src/testing/utils/claimed";
import { claimRequest } from "src/testing/utils/claimRequest";
import { rejection } from "src/testing/utils/rejection";

export const registerOwnersTests = (register: Register) => {
  register(
    "pause and resume never restore an old execution's authority",
    async ({ first, second }) => {
      const owner = { key: "account", generation: "session" };

      await first.changeOwner({ owner, action: "activate", at: 1000 });
      await first.submit(createSubmission("one", { owner }));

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

      await second.changeOwner({ owner, action: "pause", at: 1001 });
      await second.changeOwner({ owner, action: "resume", at: 1002 });

      const result = await first.renew({
        lease: claimed.job.lifecycle.lease,
        at: 1003,
        duration: 60_000,
      });

      assert(
        result.status === "stale",
        "Resuming an owner restored obsolete authority.",
      );
    },
  );

  register("revocation is irreversible for a generation", async ({ first }) => {
    const owner = { key: "account", generation: "old" };

    await first.changeOwner({ owner, action: "activate", at: 1000 });
    await first.changeOwner({ owner, action: "revoke", at: 1001 });

    assert(
      (await rejection(() =>
        first.changeOwner({ owner, action: "activate", at: 1002 }),
      )) === "OWNER_REVOKED",
      "A revoked generation was resurrected.",
    );
  });

  register(
    "an owner key has one current generation, paused or active, even when sessions race",
    async ({ first, second }) => {
      const older = { key: "account", generation: "older" };
      const newer = { key: "account", generation: "newer" };

      const raced = await Promise.all([
        rejection(() =>
          first.changeOwner({ owner: older, action: "activate", at: 1000 }),
        ),
        rejection(() =>
          second.changeOwner({ owner: newer, action: "activate", at: 1000 }),
        ),
      ]);

      assert(
        raced.filter((code) => code === null).length === 1 &&
          raced.includes("OWNER_CONFLICT"),
        "Two generations of one owner became current.",
      );

      const winner = raced[0] === null ? older : newer;
      const loser = raced[0] === null ? newer : older;

      await first.changeOwner({ owner: winner, action: "pause", at: 1001 });
      assert(
        (await rejection(() =>
          second.changeOwner({ owner: loser, action: "activate", at: 1002 }),
        )) === "OWNER_CONFLICT",
        "A paused generation stopped being current.",
      );

      await first.changeOwner({ owner: winner, action: "revoke", at: 1003 });
      assert(
        (await rejection(() =>
          second.changeOwner({ owner: loser, action: "activate", at: 1004 }),
        )) === null,
        "A revoked generation still blocked its replacement.",
      );
    },
  );

  register(
    "repeating an owner's current state keeps its revision, so running work stays current",
    async ({ first }) => {
      const owner = { key: "account", generation: "session" };

      await first.changeOwner({ owner, action: "activate", at: 1000 });
      await first.submit(createSubmission("one", { owner }));

      const { lease } = await claimed(first, "one");

      await first.changeOwner({ owner, action: "resume", at: 1001 });
      await first.changeOwner({ owner, action: "activate", at: 1002 });

      assert(
        (await first.renew({ lease, at: 1003, duration: 60_000 })).status ===
          "applied",
        "Resuming an active owner invalidated its running execution.",
      );

      await first.changeOwner({ owner, action: "pause", at: 1004 });

      const paused = await first.readOwner(owner);

      await first.changeOwner({ owner, action: "pause", at: 1005 });
      assert(
        (await first.readOwner(owner))?.revision === paused?.revision,
        "Pausing a paused owner changed its revision.",
      );
    },
  );
};
