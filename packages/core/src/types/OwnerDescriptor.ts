import type { z } from "zod";

import type { ownerDescriptorSchema } from "src/utils/internal/schema/ownerDescriptorSchema";

/**
 * The stored identity of an owner generation: its encoded key and the
 * generation that is current for it. Adapters see it; applications use
 * `{ key, generation }` with key parts.
 *
 * @example
 * ```ts
 * const descriptor: OwnerDescriptor = {
 *   key: "v1:%5B%22crew%22%2C%22ada%22%5D",
 *   generation: "g1",
 * };
 * ```
 */
export type OwnerDescriptor = z.infer<typeof ownerDescriptorSchema>;
