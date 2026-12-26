import * as z from "zod";

/**
 * The persisted shape of a deduplication slot.
 */
export const slotSchema = z.strictObject({
  scope: z.string(),
  key: z.string(),
  job: z.strictObject({ id: z.string() }),
  fingerprint: z.string(),
  mode: z.enum(["join-pending", "join-active"]),
});
