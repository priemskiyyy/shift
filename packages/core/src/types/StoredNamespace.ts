import type { z } from "zod";

import type { namespaceSchema } from "src/utils/internal/schema/namespaceSchema";

/**
 * The persisted record of a namespace: its counters and the configuration it
 * was opened with.
 */
export type StoredNamespace = z.infer<typeof namespaceSchema>;
