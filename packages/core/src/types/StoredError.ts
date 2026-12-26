import type { z } from "zod";

import type { errorSchema } from "src/utils/internal/schema/errorSchema";

/**
 * The code and category of a failure, with no message or payload.
 */
export type StoredError = z.infer<typeof errorSchema>;
