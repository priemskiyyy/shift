import type { Settlement } from "src/types/Settlement";

/**
 * Opaque continuation returned only by the execution context.
 *
 * @example
 * ```ts
 * return context.yield();
 * ```
 */
export class TaskContinuation {
  #outcome: Extract<Settlement, { status: "yielded" | "deferred" }>;

  constructor(
    outcome: Extract<Settlement, { status: "yielded" | "deferred" }>,
  ) {
    this.#outcome = outcome;
    Object.freeze(this);
  }

  read = () => this.#outcome;
}
