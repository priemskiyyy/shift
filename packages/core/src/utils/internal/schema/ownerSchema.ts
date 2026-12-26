import * as z from "zod";

import { counterSchema } from "src/utils/internal/schema/counterSchema";
import { ownerDescriptorSchema } from "src/utils/internal/schema/ownerDescriptorSchema";

/**
 * The persisted shape of an owner record.
 */
export const ownerSchema = z.strictObject({
  descriptor: ownerDescriptorSchema,
  state: z.enum(["active", "paused", "revoked"]),
  revision: counterSchema,
  timestamps: z.strictObject({
    created: counterSchema,
    updated: counterSchema,
  }),
});
