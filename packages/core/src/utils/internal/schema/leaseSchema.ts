import * as z from "zod";

import { counterSchema } from "src/utils/internal/schema/counterSchema";
import { identitySchema } from "src/utils/internal/schema/identitySchema";

export const leaseSchema = z.strictObject({
  namespace: identitySchema,
  job: z.strictObject({ id: identitySchema }),
  runner: z.strictObject({ id: identitySchema }),
  execution: z.strictObject({ id: identitySchema }),
  fence: counterSchema,
  expires: counterSchema,
  owner: z.strictObject({ revision: counterSchema }).nullable(),
});
