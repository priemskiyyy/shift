import * as z from "zod";

import { counterSchema } from "src/utils/internal/schema/counterSchema";

/**
 * The persisted shape of a namespace record.
 */
export const namespaceSchema = z.strictObject({
  name: z.string(),
  revision: counterSchema,
  sequence: counterSchema,
  claims: counterSchema,
  configuration: z.strictObject({
    concurrency: counterSchema.min(1),
    capacity: counterSchema.min(1),
    installation: z.string().nullable(),
    requireBinding: z.boolean(),
  }),
});
