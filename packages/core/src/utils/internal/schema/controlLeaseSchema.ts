import * as z from "zod";

import { counterSchema } from "src/utils/internal/schema/counterSchema";

/**
 * The persisted shape of a control lease.
 */
export const controlLeaseSchema = z.strictObject({
  holder: z.string(),
  fence: counterSchema,
  expires: counterSchema,
});
