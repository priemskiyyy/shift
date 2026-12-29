import { is, ms } from "@priemskiyyy/noon";
import type { Duration } from "@priemskiyyy/noon";
import * as z from "zod";

import { OwnerHandle } from "src/utils/internal/owners/OwnerHandle";
import { counterSchema } from "src/utils/internal/schema/counterSchema";
import { identitySchema } from "src/utils/internal/schema/identitySchema";
import { policySchema } from "src/utils/internal/schema/policySchema";

export const submissionOptionsSchema = z.strictObject({
  owner: z.instanceof(OwnerHandle).optional(),
  request: z.strictObject({ id: identitySchema }).optional(),
  effect: z.strictObject({ key: identitySchema }).optional(),
  dedupe: z
    .strictObject({
      key: z.array(
        z.union([z.string(), z.number().finite(), z.boolean(), z.null()]),
      ),
      mode: z.enum(["join-pending", "join-active"]),
    })
    .optional(),
  // One object and no union: for a wrong `notBefore` a union of zod names the key as unknown.
  timing: z
    .strictObject({
      delay: z.custom<Duration>(is.duration).transform(ms).optional(),
      // Exact, so that a moment that is `undefined` by mistake does not run the job at once.
      notBefore: counterSchema.exactOptional(),
      expires: z.strictObject({ at: counterSchema }).optional(),
    })
    .refine((timing) => !("delay" in timing && "notBefore" in timing), {
      path: ["notBefore"],
    })
    .transform((timing) => ({
      delay: timing.delay ?? 0,
      notBefore: timing.notBefore ?? null,
      expires: timing.expires?.at ?? null,
    }))
    .prefault({}),
  priority: policySchema.shape.priority.default(0),
});
