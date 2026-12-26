import * as z from "zod";

import { counterSchema } from "src/utils/internal/schema/counterSchema";

export const errorSchema = z.strictObject({
  code: z.enum([
    "TASK_FAILED",
    "TASK_TIMEOUT",
    "INVALID_INPUT",
    "INVALID_OUTPUT",
    "INVALID_CHECKPOINT",
    "MIGRATION_FAILED",
    "NO_PROGRESS",
    "OWNER_REQUIRED",
  ]),
  category: z.enum(["application", "contract", "interruption"]),
  occurred: counterSchema,
});
