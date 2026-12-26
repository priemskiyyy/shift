import type { z } from "zod";

import type { jobSchema } from "src/utils/internal/schema/jobSchema";

/**
 * The persisted record of one job: its lifecycle, payload, policy, owner,
 * counts and timestamps.
 */
export type StoredJob = z.infer<typeof jobSchema>;
