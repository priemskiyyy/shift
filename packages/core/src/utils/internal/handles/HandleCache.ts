type Cacheable = { idle: () => boolean };

/** A bounded handle cache: once full, the oldest idle handle makes room, and a handle someone watches is never dropped. */
export class HandleCache<THandle extends Cacheable> {
  #entries = new Map<string, THandle>();

  #limit: number;

  constructor(limit: number) {
    this.#limit = limit;
  }

  get = (key: string): THandle | undefined => {
    const handle = this.#entries.get(key);

    if (handle === undefined) {
      return undefined;
    }

    this.#entries.delete(key);
    this.#entries.set(key, handle);

    return handle;
  };

  set = (key: string, handle: THandle) => {
    this.#entries.set(key, handle);

    for (const [oldest, candidate] of this.#entries) {
      if (this.#entries.size <= this.#limit) {
        return;
      }

      if (oldest !== key && candidate.idle()) {
        this.#entries.delete(oldest);
      }
    }
  };

  /** The cached handle for `key`, or the one `create` makes, which is cached. */
  resolve = (key: string, create: () => THandle): THandle => {
    const existing = this.get(key);

    if (existing !== undefined) {
      return existing;
    }

    const handle = create();

    this.set(key, handle);

    return handle;
  };

  values = () => this.#entries.values();

  clear = () => {
    this.#entries.clear();
  };
}
