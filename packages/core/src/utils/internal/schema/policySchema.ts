import * as z from "zod";

import { PRIORITY_LIMIT } from "src/utils/constants/limits";
import { counterSchema } from "src/utils/internal/schema/counterSchema";

export const policySchema = z.strictObject({
  retry: z.strictObject({
    maxRetries: counterSchema,
    backoff: z.object({
      initial: counterSchema,
      max: counterSchema,
      jitter: z.enum(["none", "full"]),
    }),
  }),
  constraints: z.strictObject({
    network: z.enum(["online", "unmetered"]).nullable(),
  }),
  timeout: counterSchema.min(1).nullable(),
  priority: z.number().int().min(-PRIORITY_LIMIT).max(PRIORITY_LIMIT),
});
