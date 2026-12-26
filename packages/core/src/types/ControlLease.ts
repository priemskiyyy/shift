import type { z } from "zod";

import type { controlLeaseSchema } from "src/utils/internal/schema/controlLeaseSchema";

/**
 * The short lease that serializes scheduler reconciliation across processes.
 */
export type ControlLease = z.infer<typeof controlLeaseSchema>;
