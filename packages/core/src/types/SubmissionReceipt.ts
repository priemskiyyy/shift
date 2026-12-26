import type { z } from "zod";

import type { receiptSchema } from "src/utils/internal/schema/receiptSchema";

/**
 * Remembers which job an enqueue request created, so a repeated request returns
 * the same job.
 */
export type SubmissionReceipt = z.infer<typeof receiptSchema>;
