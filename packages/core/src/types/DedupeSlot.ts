import type { z } from "zod";

import type { slotSchema } from "src/utils/internal/schema/slotSchema";

/**
 * Reserves a deduplication key for the job that holds it while the join mode
 * allows joining.
 */
export type DedupeSlot = z.infer<typeof slotSchema>;
