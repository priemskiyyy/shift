import type { z } from "zod";

import type { querySchema } from "src/utils/internal/schema/querySchema";

export type JobQueryInput = z.input<typeof querySchema>;
