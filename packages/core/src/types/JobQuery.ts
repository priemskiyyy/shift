import type { z } from "zod";

import type { querySchema } from "src/utils/internal/schema/querySchema";

/**
 * A validated query for stored jobs, with its defaults applied.
 */
export type JobQuery = z.output<typeof querySchema>;
