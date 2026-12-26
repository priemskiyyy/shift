import type { z } from "zod";

import type { leaseSchema } from "src/utils/internal/schema/leaseSchema";

/**
 * Proof that one execution holds a job: who runs it, the fence that makes a
 * stale holder lose, and when it expires.
 */
export type LeaseToken = z.infer<typeof leaseSchema>;
