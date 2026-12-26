import type { z } from "zod";

import type { intentSchema } from "src/utils/internal/schema/intentSchema";

/**
 * The durable record of whether background delivery is wanted, and by which
 * adapter.
 */
export type SchedulerIntent = z.infer<typeof intentSchema>;
