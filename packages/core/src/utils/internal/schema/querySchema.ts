import * as z from "zod";

import { DEFAULT_PAGE_SIZE } from "src/utils/constants/defaults";
import { MAXIMUM_PAGE_SIZE } from "src/utils/constants/limits";
import { counterSchema } from "src/utils/internal/schema/counterSchema";
import { lifecycleSchema } from "src/utils/internal/schema/lifecycleSchema";
import { nameSchema } from "src/utils/internal/schema/nameSchema";
import { ownerDescriptorSchema } from "src/utils/internal/schema/ownerDescriptorSchema";

const state = z.enum(
  lifecycleSchema.options.map((variant) => variant.shape.state.value),
);

export const querySchema = z.strictObject({
  task: nameSchema.optional(),
  owner: ownerDescriptorSchema.optional(),
  states: z
    .array(state)
    .transform((states) => [...new Set(states)].sort())
    .optional(),
  after: counterSchema.optional(),
  payload: z.enum(["retained", "pruned"]).optional(),
  settled: z.strictObject({ before: counterSchema }).optional(),
  limit: z
    .number()
    .int()
    .min(1)
    .max(MAXIMUM_PAGE_SIZE)
    .default(DEFAULT_PAGE_SIZE),
  order: z.enum(["newest", "oldest"]).default("newest"),
});
