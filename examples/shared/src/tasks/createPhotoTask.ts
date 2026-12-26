import { task } from "@priemskiyyy/shift";
import { z } from "zod";
import { RETRY } from "../constants/RETRY";
import type { FieldApi } from "../types/FieldApi";
import { runRequest } from "./runRequest";

/** Uploads one photo exactly once: the job's effect key makes a replayed request a no-op. */
export const createPhotoTask = (api: FieldApi) =>
  task({
    input: z.object({ name: z.string().min(1).max(60) }),
    output: z.object({ name: z.string() }),
    owned: true,
    retry: RETRY,
    constraints: { network: "online" },
    run: async (input, context) => {
      await runRequest(() =>
        api.uploadPhoto({
          name: input.name,
          key: context.effect.key,
          signal: context.signal,
        }),
      );

      return { name: input.name };
    },
  });
