import type { z } from "zod";

import type { progressSchema } from "src/utils/internal/schema/progressSchema";

/**
 * Best-effort progress a handler reports: a fraction, completed of total, or a
 * short message.
 *
 * @example
 * ```ts
 * context.reportProgress({ completed: 3, total: 6, unit: "pages" });
 * ```
 */
export type JobProgress = z.infer<typeof progressSchema>;
