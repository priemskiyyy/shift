import * as z from "zod";

import { counterSchema } from "src/utils/internal/schema/counterSchema";
import { reasonSchema } from "src/utils/internal/schema/reasonSchema";

export const deferOptionsSchema = z.object({
  reason: reasonSchema,
  until: counterSchema,
});
