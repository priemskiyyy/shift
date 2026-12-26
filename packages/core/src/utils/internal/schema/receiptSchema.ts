import * as z from "zod";

import { counterSchema } from "src/utils/internal/schema/counterSchema";

/**
 * The persisted shape of a submission receipt.
 */
export const receiptSchema = z.strictObject({
  scope: z.string(),
  request: z.object({ id: z.string() }),
  fingerprint: z.string(),
  job: z.strictObject({ id: z.string() }),
  created: counterSchema,
});
