import { isolate } from "src/utils/common/isolate";

/**
 * A small observable value: read it, replace it, and be told when it changes.
 * Listener failures never reach the writer.
 *
 * @example
 * ```ts
 * const store = new ValueStore({ count: 0 });
 * const unsubscribe = store.subscribe(() => render(store.get()));
 *
 * store.set({ count: 1 });
 * unsubscribe();
 * ```
 */
export class ValueStore<TValue> {
  #value: TValue;

  #listeners = new Set<{ notify: () => void }>();

  #notifying = false;

  #pending = false;

  constructor(value: TValue) {
    this.#value = value;
  }

  get = () => this.#value;

  subscribe = (notify: () => void) => {
    const subscription = { notify };

    this.#listeners.add(subscription);

    return () => {
      this.#listeners.delete(subscription);
    };
  };

  set = (value: TValue) => {
    if (Object.is(value, this.#value)) {
      return;
    }

    this.#value = value;
    this.#pending = true;

    if (this.#notifying) {
      return;
    }

    this.#notifying = true;

    try {
      while (this.#pending) {
        this.#pending = false;

        for (const subscription of [...this.#listeners]) {
          if (!this.#listeners.has(subscription)) {
            continue;
          }

          isolate(subscription.notify);
        }
      }
    } finally {
      this.#notifying = false;
    }
  };

  clear = () => this.#listeners.clear();
}
