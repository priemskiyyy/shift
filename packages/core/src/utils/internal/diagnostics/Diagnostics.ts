import type { DiagnosticCode } from "src/types/DiagnosticCode";
import type { DiagnosticEvent } from "src/types/DiagnosticEvent";
import type { ShiftRuntime } from "src/types/ShiftRuntime";
import { isolate } from "src/utils/common/isolate";
import { ValueStore } from "src/utils/common/ValueStore";
import { DIAGNOSTIC_LIMIT } from "src/utils/constants/limits";

/**
 * Bounded, payload-free library diagnostics.
 *
 * @example
 * ```ts
 * jobs.diagnostics.events.subscribe(console.log);
 * ```
 */
export class Diagnostics {
  #runtime: ShiftRuntime;

  #sequence = 0;

  #state = new ValueStore<DiagnosticEvent[]>([]);

  #listeners = new Set<(event: DiagnosticEvent) => void>();

  constructor(runtime: ShiftRuntime) {
    this.#runtime = runtime;
    Object.freeze(this.#state.get());
  }

  /**
   * The latest events, oldest first, at most one hundred.
   *
   * @example
   * ```ts
   * const events = jobs.diagnostics.get();
   * ```
   */
  get = this.#state.get;

  /**
   * Calls `listener` whenever the list changes and returns the function that
   * stops it.
   *
   * @example
   * ```ts
   * const unsubscribe = jobs.diagnostics.subscribe(render);
   * ```
   */
  subscribe = this.#state.subscribe;

  /** @internal Only the library emits events. */
  emit = (code: DiagnosticCode) => {
    const event = Object.freeze({
      sequence: ++this.#sequence,
      code,
      at: this.#runtime.now(),
    });

    const events = [...this.#state.get(), event].slice(-DIAGNOSTIC_LIMIT);

    Object.freeze(events);
    this.#state.set(events);

    for (const listener of [...this.#listeners]) {
      isolate(() => listener(event));
    }
  };

  /**
   * Calls `listener` with each new event and returns the function that stops it.
   * A throwing listener affects no other.
   *
   * @example
   * ```ts
   * const stop = jobs.diagnostics.subscribeEvents((event) => log(event.code));
   * ```
   */
  events = {
    subscribe: (listener: (event: DiagnosticEvent) => void) => {
      const wrapped = (event: DiagnosticEvent) => listener(event);

      this.#listeners.add(wrapped);

      return () => {
        this.#listeners.delete(wrapped);
      };
    },
  };

  /** @internal The Shift closes its diagnostics when it is disposed. */
  close = () => {
    this.#state.clear();
    this.#listeners.clear();
  };
}
