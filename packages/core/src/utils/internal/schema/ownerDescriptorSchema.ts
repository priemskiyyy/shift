import * as z from "zod";

import { identitySchema } from "src/utils/internal/schema/identitySchema";

export const ownerDescriptorSchema = z.strictObject({
  key: identitySchema,
  generation: identitySchema,
});
