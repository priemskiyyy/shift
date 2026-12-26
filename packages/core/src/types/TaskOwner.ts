/**
 * The owner generation a job was enqueued under.
 *
 * @example
 * ```ts
 * const account = context.owner.key[1];
 * ```
 */
export type TaskOwner = {
  /** The key parts the generation was activated with. */
  key: Array<string | number | boolean | null>;
  /** The generation, which changes when the owner is replaced. */
  generation: string;
};
