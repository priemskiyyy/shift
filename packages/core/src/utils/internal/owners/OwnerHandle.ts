import type { OwnerDescriptor } from "src/types/OwnerDescriptor";
import type { OwnerView } from "src/types/OwnerView";
import type { QueueClient } from "src/utils/internal/runtime/QueueClient";
import { ObservedRecord } from "src/utils/internal/handles/ObservedRecord";
import { decodeKey } from "src/utils/internal/keys/decodeKey";
import { getOwnerId } from "src/utils/internal/protocol/getOwnerId";

/**
 * A durable owner generation, never a replacement for application
 * authorization.
 *
 * @example
 * ```ts
 * await owner.revoke();
 * ```
 */
export class OwnerHandle {
  #descriptor: OwnerDescriptor;

  #key: Array<string | number | boolean | null>;

  #queue: QueueClient;

  #record: ObservedRecord<OwnerView>;

  constructor(queue: QueueClient, descriptor: OwnerDescriptor) {
    this.#queue = queue;
    this.#descriptor = Object.freeze({ ...descriptor });
    this.#key = decodeKey(descriptor.key);
    Object.freeze(this.#key);
    this.#record = new ObservedRecord(
      async () => {
        const session = await queue.ready();
        const value = await session.readOwner(this.descriptor);

        if (value === null) {
          return null;
        }

        // The stored record carries the encoded key; an observer sees the parts it activated with.
        return {
          value: Object.freeze({
            key: this.#key,
            generation: value.descriptor.generation,
            state: value.state,
            revision: value.revision,
            timestamps: Object.freeze({ ...value.timestamps }),
          }),
          revision: value.revision.toString(),
        };
      },
      (listener) =>
        queue.watch(listener, (change) =>
          change.owners.includes(getOwnerId(descriptor)),
        ),
      !queue.isOpen(),
    );
  }

  /** The key parts this generation was created with. */
  get key() {
    return this.#key;
  }

  /**
   * The generation this handle names.
   *
   * @example
   * ```ts
   * const generation = owner.generation;
   * ```
   */
  get generation() {
    return this.#descriptor.generation;
  }

  /** @internal The storage identity, with the key encoded. */
  get descriptor() {
    return this.#descriptor;
  }

  /**
   * The newest snapshot of the generation, synchronously.
   *
   * @example
   * ```ts
   * const snapshot = owner.get();
   * ```
   */
  get = () => this.#record.get();

  /**
   * Loads a fresh snapshot from storage and resolves with it. It never rejects.
   *
   * @example
   * ```ts
   * const snapshot = await owner.read();
   * ```
   */
  read = () => this.#record.refresh();

  /**
   * Calls `listener` whenever the generation changes and returns the function
   * that stops it.
   *
   * @example
   * ```ts
   * const unsubscribe = owner.subscribe(() => render(owner.get()));
   * ```
   */
  subscribe = (listener: () => void) => this.#record.subscribe(listener);

  /**
   * Pauses the generation: its queued jobs wait, its running jobs are
   * interrupted, and enqueueing under it is refused until `resume()`.
   *
   * @example
   * ```ts
   * await owner.pause();
   * ```
   */
  pause = () => this.#change("pause");

  /**
   * Makes a paused generation active again, so its jobs continue.
   *
   * @example
   * ```ts
   * await owner.resume();
   * ```
   */
  resume = () => this.#change("resume");

  /**
   * Ends the generation for good: its jobs are cancelled, enqueueing under it is
   * refused with `OWNER_REVOKED`, and it can never be activated again.
   *
   * @example
   * ```ts
   * await owner.revoke();
   * ```
   */
  revoke = () => this.#change("revoke");

  /** @internal The owner registry closes handles when the Shift is disposed. */
  close = () => this.#record.close();

  #change = async (action: "pause" | "resume" | "revoke") => {
    const session = await this.#queue.ready();

    const result = await session.changeOwner({
      owner: this.descriptor,
      action,
      at: this.#queue.runtime.now(),
    });

    await this.#record.refresh();

    return result;
  };
}
