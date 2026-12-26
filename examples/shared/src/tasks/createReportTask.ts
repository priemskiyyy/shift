import { task } from "@priemskiyyy/shift";
import { z } from "zod";
import { RETRY } from "../constants/RETRY";
import type { FieldApi } from "../types/FieldApi";
import { runRequest } from "./runRequest";

/** Submits an inspection report one page at a time and resumes from its checkpoint after any interruption. */
export const createReportTask = (api: FieldApi) =>
  task({
    input: z.object({
      pages: z.number().int().min(1).max(12),
    }),
    output: z.object({ pages: z.number() }),
    checkpoint: z.object({ completed: z.number().int().nonnegative() }),
    owned: true,
    retry: RETRY,
    constraints: { network: "online" },
    run: async (input, context) => {
      let completed = context.checkpoint?.completed ?? 0;

      while (completed < input.pages) {
        await context.assertCurrent();

        const page = completed + 1;

        await runRequest(() =>
          api.submitPage({
            page,
            key: context.effect.derive([page]),
            signal: context.signal,
          }),
        );
        completed = page;
        await context.saveCheckpoint({ completed });
        context.reportProgress({
          completed,
          total: input.pages,
          unit: "pages",
        });

        if (completed < input.pages && context.shouldYield()) {
          return context.yield();
        }
      }

      return { pages: completed };
    },
  });
