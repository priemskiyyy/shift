import type { OwnerDescriptor } from "src/types/OwnerDescriptor";
import type { QueueClient } from "src/utils/internal/runtime/QueueClient";
import { encodeKey } from "src/utils/internal/keys/encodeKey";
import { OwnerHandle } from "src/utils/internal/owners/OwnerHandle";
import { ownerDescriptorSchema } from "src/utils/internal/schema/ownerDescriptorSchema";
import { parseOption } from "src/utils/internal/schema/parseOption";

type OwnerOptions = {
  key: Array<string | number | boolean | null>;
  generation: string;
};

export class OwnerRegistry {
  #queue: QueueClient;

  #handles = new Map<string, OwnerHandle>();

  constructor(queue: QueueClient) {
    this.#queue = queue;
  }

  /**
   * The handle of a known owner generation, created without touching storage.
   *
   * @example
   * ```ts
   * const owner = jobs.owners.get({ key: ["crew", "ada"], generation });
   * ```
   */
  get = (options: OwnerOptions) => this.#handle(this.#describe(options));

  /**
   * Makes a generation the current one for its key, creating it, and resolves
   * with its handle. Rejects with `OWNER_REVOKED` for a revoked generation and
   * `OWNER_CONFLICT` while another generation of the key is current or this one
   * is paused.
   *
   * @example
   * ```ts
   * const owner = await jobs.owners.activate({ key: ["account", id], generation });
   * ```
   */
  activate = async (options: OwnerOptions) => {
    const descriptor = this.#describe(options);
    const session = await this.#queue.ready();

    await session.changeOwner({
      owner: descriptor,
      action: "activate",
      at: this.#queue.runtime.now(),
    });

    return this.#handle(descriptor);
  };

  /** @internal The Shift closes its owner handles when it is disposed. */
  close = () => {
    for (const handle of this.#handles.values()) {
      handle.close();
    }

    this.#handles.clear();
  };

  #handle = (descriptor: OwnerDescriptor) => {
    const key = JSON.stringify([descriptor.key, descriptor.generation]);
    const existing = this.#handles.get(key);

    if (existing !== undefined) {
      return existing;
    }

    const handle = new OwnerHandle(this.#queue, descriptor);

    this.#handles.set(key, handle);

    return handle;
  };

  #describe = (options: OwnerOptions) =>
    parseOption(
      ownerDescriptorSchema,
      { key: encodeKey(options.key), generation: options.generation },
      { code: "VALIDATION", message: "The owner descriptor is not valid." },
    );
}
