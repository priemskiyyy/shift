import type { z } from "zod";

import type { ownerSchema } from "src/utils/internal/schema/ownerSchema";

/**
 * The persisted record of an owner generation and whether it is active, paused
 * or revoked.
 */
export type StoredOwner = z.infer<typeof ownerSchema>;
