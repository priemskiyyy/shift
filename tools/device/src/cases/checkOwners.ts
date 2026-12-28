import * as Crypto from "expo-crypto";
import * as SQLite from "expo-sqlite";
import { Shift, ShiftError, task } from "@priemskiyyy/shift";
import { expoSqlite } from "@priemskiyyy/shift-expo-sqlite";
import { z } from "zod";
import type { Check } from "src/cases/Check";
import { getFailure } from "src/utils/getFailure";
import { pause } from "src/utils/pause";
import { waitUntil } from "src/utils/waitUntil";
import { runtime } from "src/shift/runtime";

/** Signs Ada out while her job runs and signs Grace in, on this device's storage. */
export const checkOwners = async (): Promise<Check[]> => {
  const name = `owners-${Crypto.randomUUID()}.db`;
  const pages: string[] = [];
  let refusal: string | null = null;

  // Ignores its signal on purpose: the queue has to refuse it, not the handler's good manners.
  const upload = task({
    input: z.object({ pages: z.number().int() }),
    checkpoint: z.object({ page: z.number().int() }),
    owned: true,
    run: async (input, context) => {
      for (let page = 1; page <= input.pages; page += 1) {
        await pause(200);

        try {
          await context.saveCheckpoint({ page });
        } catch (error) {
          refusal = error instanceof ShiftError ? error.code : `${error}`;

          throw error;
        }

        pages.push(`${context.owner.key[1]}:${page}`);
      }
    },
  });

  const open = () =>
    new Shift({
      namespace: "owners-v1",
      runtime,
      queue: expoSqlite({ sdk: SQLite, database: { name } }),
      tasks: { upload },
    });

  const jobs = open();
  const adaKey = ["account", "ada"];

  const ada = await jobs.owners.activate({
    key: adaKey,
    generation: "session-1",
  });

  const running = await jobs
    .task("upload")
    .enqueue({ pages: 50 }, { owner: ada });

  const waiting = await jobs
    .task("upload")
    .enqueue({ pages: 1 }, { owner: ada });

  if (running.status !== "accepted" || waiting.status !== "accepted") {
    return [{ claim: "accepts the jobs", pass: false, seen: running.status }];
  }

  await jobs.start();

  const began = await waitUntil(() => pages.length >= 3, 15_000);

  await ada.revoke();

  const grace = await jobs.owners.activate({
    key: ["account", "grace"],
    generation: "session-2",
  });

  const written = pages.length;
  const late = await jobs.task("upload").enqueue({ pages: 1 }, { owner: ada });

  const next = await jobs
    .task("upload")
    .enqueue({ pages: 2 }, { owner: grace });

  const limit = { timeout: { seconds: 30 } };
  const first = await running.job.wait(limit);
  const second = await waiting.job.wait(limit);
  const third = next.status === "accepted" ? await next.job.wait(limit) : null;

  await jobs.dispose();

  const restarted = open();

  const revived = await getFailure(
    restarted.owners.activate({ key: adaKey, generation: "session-1" }),
  );

  await restarted.dispose();

  const firstState = first.status === "ready" ? first.value.state : null;
  const secondState = second.status === "ready" ? second.value.state : null;
  const thirdState = third?.status === "ready" ? third.value.state : null;
  const lateCode = late.status === "rejected" ? late.error.code : late.status;
  const adaPages = pages.filter((page) => page.startsWith("ada"));

  return [
    { claim: "Ada's job was running", pass: began, seen: written },
    {
      claim: "refuses Ada's write after she signed out",
      pass: refusal !== null,
      seen: refusal,
    },
    {
      claim: "keeps no page of Ada after the sign-out",
      pass: adaPages.length <= written,
      seen: adaPages.length,
    },
    {
      claim: "cancels the running job",
      pass: firstState === "cancelled",
      seen: firstState,
    },
    {
      claim: "cancels the waiting job, which never runs",
      pass: secondState === "cancelled",
      seen: secondState,
    },
    {
      claim: "rejects a new job for Ada's old session",
      pass: lateCode === "OWNER_REVOKED",
      seen: lateCode,
    },
    {
      claim: "runs Grace's job",
      pass: thirdState === "succeeded",
      seen: thirdState,
    },
    {
      claim: "still refuses Ada's old session after a restart",
      pass: revived === "OWNER_REVOKED",
      seen: revived,
    },
  ];
};
