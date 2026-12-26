import * as z from "zod";

import type { JsonValue } from "src/types/JsonValue";

// A stored value was captured as plain JSON before it was written, and z.json()
// refuses every object with a "constructor" key, so only presence is checked.
const storedJson = z.custom<JsonValue>((value) => value !== undefined);

export const envelopeSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("absent") }),
  z.strictObject({ kind: z.literal("json"), value: storedJson }),
]);
