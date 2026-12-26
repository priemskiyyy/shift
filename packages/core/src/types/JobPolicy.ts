import type { z } from "zod";

import type { policySchema } from "src/utils/internal/schema/policySchema";

/**
 * The retry, network, timeout and priority policy a job was enqueued with.
 */
export type JobPolicy = z.infer<typeof policySchema>;
