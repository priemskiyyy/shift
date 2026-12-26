import * as z from "zod";

import { counterSchema } from "src/utils/internal/schema/counterSchema";

/**
 * The persisted shape of a scheduler intent.
 */
export const intentSchema = z.strictObject({
  enabled: z.boolean(),
  adapter: z.string(),
  revision: counterSchema,
  signature: z.string(),
});
