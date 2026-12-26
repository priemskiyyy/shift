import * as z from "zod";

import { counterSchema } from "src/utils/internal/schema/counterSchema";
import { envelopeSchema } from "src/utils/internal/schema/envelopeSchema";
import { identitySchema } from "src/utils/internal/schema/identitySchema";
import { lifecycleSchema } from "src/utils/internal/schema/lifecycleSchema";
import { ownerDescriptorSchema } from "src/utils/internal/schema/ownerDescriptorSchema";
import { policySchema } from "src/utils/internal/schema/policySchema";
import { progressSchema } from "src/utils/internal/schema/progressSchema";

/**
 * The persisted shape of a job.
 */
export const jobSchema = z.strictObject({
  namespace: identitySchema,
  id: identitySchema,
  task: z.strictObject({ id: identitySchema, version: counterSchema.min(1) }),
  protocol: z.literal(1),
  revision: counterSchema.min(1),
  sequence: counterSchema.min(1),
  lifecycle: lifecycleSchema,
  payload: z.discriminatedUnion("status", [
    z.strictObject({
      status: z.literal("retained"),
      input: envelopeSchema,
      checkpoint: envelopeSchema,
    }),
    z.strictObject({ status: z.literal("pruned"), at: counterSchema }),
  ]),
  policy: policySchema,
  owner: ownerDescriptorSchema.nullable(),
  effect: z.strictObject({
    key: identitySchema,
    outcome: z.enum(["not-started", "reported-complete", "unknown"]),
  }),
  timestamps: z.strictObject({
    created: counterSchema,
    updated: counterSchema,
    eligible: counterSchema,
    expires: counterSchema.nullable(),
    settled: counterSchema.nullable(),
  }),
  counts: z.strictObject({
    execution: counterSchema,
    failure: counterSchema,
    interruption: counterSchema,
    yield: counterSchema,
    noProgress: counterSchema,
  }),
  checkpoint: z.strictObject({
    revision: counterSchema,
    claimed: counterSchema,
  }),
  claim: z.strictObject({ fence: counterSchema }),
  progress: progressSchema.nullable(),
  dedupe: z
    .object({
      scope: identitySchema,
      key: identitySchema,
      mode: z.enum(["join-pending", "join-active"]),
      fingerprint: identitySchema,
    })
    .nullable(),
});
