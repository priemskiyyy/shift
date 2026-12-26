import type { RecordsChange } from "src/types/internal/RecordsChange";
import type { QueueAdapter } from "src/types/QueueAdapter";
import type { QueueChange } from "src/types/QueueChange";
import type { ShiftRuntime } from "src/types/ShiftRuntime";
import type { StorageStatus } from "src/types/StorageStatus";
import type { StoredNamespace } from "src/types/StoredNamespace";
import type { QueueSession } from "src/utils/QueueSession";
import { isolate } from "src/utils/common/isolate";
import { ValueStore } from "src/utils/common/ValueStore";
import { withinBudget } from "src/utils/common/withinBudget";
import { UNKNOWN_CHANGE } from "src/utils/constants/changes";
import { CLOSE_GRACE, POLL_INTERVAL } from "src/utils/constants/defaults";
import { ShiftError } from "src/utils/ShiftError";

export class QueueClient {
  #adapter: QueueAdapter;

  #configuration: StoredNamespace["configuration"];

  #opening: Promise<QueueSession> | null = null;

  #session: QueueSession | null = null;

  #closed = false;

  #accepting = true;

  #unsubscribe: (() => void) | null = null;

  #watchers = new Set<{
    notify: () => void;
    interested: (change: RecordsChange) => boolean;
  }>();

  #timer: { cancel: () => void } | null = null;

  #lifecycle: (() => void) | null = null;

  #revision = -1;

  namespace: string;

  runtime: ShiftRuntime;

  binding: string | null;

  status = new ValueStore<StorageStatus>(
    Object.freeze({ status: "uninitialized" }),
  );

  constructor(options: {
    queue: QueueAdapter;
    namespace: string;
    runtime: ShiftRuntime;
    configuration: StoredNamespace["configuration"];
  }) {
    this.#adapter = options.queue;
    this.#configuration = options.configuration;
    this.namespace = options.namespace;
    this.runtime = options.runtime;
    this.binding = options.configuration.installation;
  }

  /** False once disposal began: a handle created now starts out `disposed`. */
  isOpen = () => !this.#closed && this.#accepting;

  assertOpen = () => {
    if (!this.isOpen()) {
      throw new ShiftError({
        code: "DISPOSED",
        message:
          "This Shift was disposed. Create a new Shift to keep working with jobs.",
      });
    }
  };

  closeAdmission = () => {
    this.#accepting = false;
    // A handle that its cache dropped is still watched here, and reads that the Shift is gone.
    this.#notify();
  };

  describe = () => ({
    kind: this.#adapter.kind,
    capabilities: this.#adapter.capabilities,
  });

  ready = (): Promise<QueueSession> => {
    this.assertOpen();

    if (this.#opening !== null) {
      return this.#opening;
    }

    this.#opening = Promise.resolve()
      .then(() =>
        this.#adapter.open({
          namespace: this.namespace,
          configuration: this.#configuration,
        }),
      )
      .then(async (session) => {
        if (this.#closed) {
          await withinBudget(this.runtime, session.close(), CLOSE_GRACE).catch(
            () => {
              // Closing is best effort, and the disposal is the answer.
            },
          );

          throw new ShiftError({
            code: "DISPOSED",
            message: "Shift was disposed while storage opened.",
          });
        }

        this.#session = session;
        this.#unsubscribe = session.observe(this.#notify);
        this.status.set(Object.freeze({ status: "ready" }));

        return session;
      })
      .catch((cause: Error) => {
        this.#opening = null;

        const error =
          cause instanceof ShiftError
            ? cause
            : new ShiftError({
                code: "QUEUE_IO",
                message: "The queue could not be opened.",
                cause,
              });

        if (!this.#closed) {
          this.status.set(Object.freeze({ status: "error", error }));
        }

        throw error;
      });

    this.status.set(Object.freeze({ status: "opening" }));

    return this.#opening;
  };

  /** What open storage reported about itself, or `null` before it opened. */
  facts = () => this.#session?.facts ?? null;

  /** Calls `listener` after a commit this process made that `interested` accepts, and after every change another process or a lost acknowledgement might have made. */
  watch = (
    listener: () => void,
    interested: (change: RecordsChange) => boolean = () => true,
  ) => {
    if (!this.isOpen()) {
      return () => {};
    }

    const watcher = { notify: () => listener(), interested };

    this.#watchers.add(watcher);

    if (this.#lifecycle === null) {
      this.#lifecycle = this.runtime.subscribeAppState(() => {
        this.#notify();
        this.#arm();
      });
    }

    this.#arm();

    return () => {
      this.#watchers.delete(watcher);

      if (this.#watchers.size === 0) {
        this.#timer?.cancel();
        this.#timer = null;
        this.#lifecycle?.();
        this.#lifecycle = null;
      }
    };
  };

  close = async () => {
    if (this.#closed) {
      return;
    }

    this.#closed = true;
    this.status.set(Object.freeze({ status: "disposed" }));
    this.#timer?.cancel();
    this.#lifecycle?.();
    this.#unsubscribe?.();
    this.#watchers.clear();

    const session = this.#session;

    this.#session = null;

    const closing =
      session === null
        ? this.#opening?.then(
            () => {},
            () => {},
          )
        : session.close();

    if (closing === undefined) {
      return;
    }

    await withinBudget(this.runtime, closing, CLOSE_GRACE).catch(() => {
      // Closing is best effort: a driver that times out or fails to close must not reject disposal.
    });
  };

  #notify = (change: QueueChange = UNKNOWN_CHANGE) => {
    if (this.#closed) {
      return;
    }

    for (const watcher of [...this.#watchers]) {
      if (change.kind === "records" && !watcher.interested(change)) {
        continue;
      }

      isolate(watcher.notify);
    }
  };

  #arm = () => {
    this.#timer?.cancel();
    this.#timer = null;

    if (
      this.#closed ||
      this.#watchers.size === 0 ||
      this.runtime.appState() !== "active"
    ) {
      return;
    }

    this.#timer = this.runtime.setTimer(() => {
      this.#timer = null;
      this.ready()
        .then((session) => session.readRevision())
        .then((revision) => {
          if (revision !== this.#revision) {
            this.#revision = revision;
            this.#notify();
          }
        })
        .catch(() => {
          this.#notify();
        })
        .finally(this.#arm);
    }, POLL_INTERVAL);
  };
}
