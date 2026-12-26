import type { OwnerDescriptor } from "src/types/OwnerDescriptor";

/** One owner generation as a string, the identity a change notification names. */
export const getOwnerId = (owner: OwnerDescriptor) =>
  JSON.stringify([owner.key, owner.generation]);
