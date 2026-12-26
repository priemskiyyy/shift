import * as z from "zod";

import { counterSchema } from "src/utils/internal/schema/counterSchema";
import { envelopeSchema } from "src/utils/internal/schema/envelopeSchema";
import { errorSchema } from "src/utils/internal/schema/errorSchema";
import { leaseSchema } from "src/utils/internal/schema/leaseSchema";
import { reasonSchema } from "src/utils/internal/schema/reasonSchema";

export const lifecycleSchema = z.discriminatedUnion("state", [
  z.strictObject({
    state: z.literal("queued"),
    reason: z.enum(["new", "retry", "continuation", "interruption-recovery"]),
  }),
  z.strictObject({ state: z.literal("blocked"), reason: reasonSchema }),
  z.strictObject({
    state: z.literal("running"),
    phase: z.enum(["preparing", "executing"]),
    lease: leaseSchema,
    cancellation: z
      .object({ reason: reasonSchema, at: counterSchema })
      .nullable(),
  }),
  z.strictObject({ state: z.literal("succeeded"), output: envelopeSchema }),
  z.strictObject({ state: z.literal("failed"), error: errorSchema }),
  z.strictObject({ state: z.literal("cancelled"), reason: reasonSchema }),
  z.strictObject({ state: z.literal("expired") }),
  z.strictObject({ state: z.literal("quarantined"), error: errorSchema }),
]);
