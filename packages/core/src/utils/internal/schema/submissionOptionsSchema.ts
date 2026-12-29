import { is, ms } from "@priemskiyyy/noon";
import type { Duration } from "@priemskiyyy/noon";
import * as z from "zod";

import { OwnerHandle } from "src/utils/internal/owners/OwnerHandle";
import { counterSchema } from "src/utils/internal/schema/counterSchema";
import { identitySchema } from "src/utils/internal/schema/identitySchema";
import { policySchema } from "src/utils/internal/schema/policySchema";

const expiry = z.strictObject({ at: counterSchema }).optional();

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
  timing: z
    .union([
      z.strictObject({
        delay: z.custom<Duration>(is.duration).transform(ms).default(0),
        expires: expiry,
      }),
      z.strictObject({
        notBefore: counterSchema,
        expires: expiry,
      }),
    ])
    .transform((timing) => ({
      delay: "delay" in timing ? timing.delay : 0,
      notBefore: "notBefore" in timing ? timing.notBefore : null,
      expires: timing.expires?.at ?? null,
    }))
    .prefault({}),
  priority: policySchema.shape.priority.default(0),
});
