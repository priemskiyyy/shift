import type { z } from "zod";

import type { envelopeSchema } from "src/utils/internal/schema/envelopeSchema";

/**
 * A persisted payload: absent, or JSON that was validated and frozen when it
 * was captured.
 */
export type RawEnvelope = z.infer<typeof envelopeSchema>;
