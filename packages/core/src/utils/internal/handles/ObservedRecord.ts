import type { Observed } from "src/types/Observed";
import { ValueStore } from "src/utils/common/ValueStore";
import { ShiftError } from "src/utils/ShiftError";

export class ObservedRecord<TValue> {
  #state: ValueStore<Observed<TValue>>;

  #load: () => Promise<{ value: TValue; revision: string } | null>;

  #watch: (listener: () => void) => () => void;

  #reservation = 0;

  #published = 0;

  #revision: string | null = null;

  #closed: boolean;

  #subscribers = 0;

  #unwatch: (() => void) | null = null;

  #previous: TValue | null = null;

  /** A record created after disposal starts out `disposed` and never loads. */
  constructor(
    load: () => Promise<{ value: TValue; revision: string } | null>,
    watch: (listener: () => void) => () => void,
    disposed: boolean,
  ) {
    this.#load = load;
    this.#watch = watch;
    this.#closed = disposed;
    this.#state = new ValueStore<Observed<TValue>>(
      Object.freeze(
        disposed
          ? { status: "disposed", previous: null }
          : { status: "uninitialized" },
      ),
    );
  }

  get = () => this.#state.get();

  idle = () => this.#subscribers === 0;

  refresh = async (): Promise<Observed<TValue>> => {
    if (this.#closed) {
      return this.get();
    }

    const reservation = ++this.#reservation;

    if (this.get().status === "uninitialized") {
      this.#state.set(Object.freeze({ status: "loading" }));
    }

    try {
      const result = await this.#load();

      // A later read has answered already, and what this one found is older.
      if (this.#closed || reservation < this.#published) {
        return this.get();
      }

      this.#published = reservation;

      if (result === null) {
        if (this.get().status === "missing") {
          return this.get();
        }

        this.#previous = null;
        this.#revision = null;
        this.#state.set(Object.freeze({ status: "missing" }));

        return this.get();
      }

      if (result.revision === this.#revision && this.get().status === "ready") {
        return this.get();
      }

      this.#revision = result.revision;
      this.#previous = result.value;
      this.#state.set(Object.freeze({ status: "ready", value: result.value }));
    } catch (cause) {
      if (this.#closed || reservation < this.#published) {
        return this.get();
      }

      if (cause instanceof ShiftError && cause.code === "DISPOSED") {
        this.#published = reservation;
        this.#state.set(
          Object.freeze({ status: "disposed", previous: this.#previous }),
        );

        return this.get();
      }

      const error =
        cause instanceof ShiftError
          ? cause
          : new ShiftError({
              code: "QUEUE_IO",
              message: "The stored record could not be read.",
              cause: cause instanceof Error ? cause : undefined,
            });

      const failure: Observed<TValue> = Object.freeze({
        status: "error",
        error,
        previous: this.#previous,
      });

      // A later read is on its way, so only the caller of this one hears that it failed.
      if (reservation !== this.#reservation) {
        return failure;
      }

      this.#published = reservation;
      this.#state.set(failure);
    }

    return this.get();
  };

  subscribe = (listener: () => void) => {
    if (this.#closed) {
      return () => {};
    }

    const cleanup = this.#state.subscribe(listener);

    this.#subscribers += 1;

    if (this.#unwatch === null) {
      this.#unwatch = this.#watch(() => {
        this.refresh().catch(() => {
          // A read never rejects: its failure is the snapshot.
        });
      });
      this.refresh().catch(() => {
        // A read never rejects: its failure is the snapshot.
      });
    }

    let active = true;

    return () => {
      if (!active) {
        return;
      }

      active = false;
      cleanup();
      this.#subscribers -= 1;

      if (this.#subscribers === 0) {
        this.#unwatch?.();
        this.#unwatch = null;
      }
    };
  };

  close = () => {
    this.#closed = true;
    this.#reservation += 1;
    this.#unwatch?.();
    this.#unwatch = null;
    this.#state.set(
      Object.freeze({ status: "disposed", previous: this.#previous }),
    );
    this.#state.clear();
  };
}
