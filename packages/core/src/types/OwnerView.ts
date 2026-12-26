import type { TaskOwner } from "src/types/TaskOwner";

/**
 * What an owner handle observes: the generation as the application wrote it
 * (the key as parts, never the storage encoding), its state and revision, and
 * when it was created and last changed.
 *
 * @example
 * ```ts
 * const observed = await owner.read();
 *
 * if (observed.status === "ready") {
 *   console.log(observed.value.key, observed.value.state);
 * }
 * ```
 */
export type OwnerView = TaskOwner & {
  state: "active" | "paused" | "revoked";
  revision: number;
  timestamps: { created: number; updated: number };
};
