import type { BackgroundReport } from "src/types/BackgroundReport";
import type { DiagnosticCode } from "src/types/DiagnosticCode";
import type { ExecutionOpportunity } from "src/types/ExecutionOpportunity";
import type { SchedulerAdapter } from "src/types/SchedulerAdapter";
import type { SchedulerDefinition } from "src/types/SchedulerDefinition";
import type { SchedulerIntent } from "src/types/SchedulerIntent";
import type { SchedulerObservation } from "src/types/SchedulerObservation";
import type { QueueClient } from "src/utils/internal/runtime/QueueClient";
import type { Runner } from "src/utils/internal/runtime/Runner";
import { ValueStore } from "src/utils/common/ValueStore";
import { withinBudget } from "src/utils/common/withinBudget";
import {
  CONTROL_LEASE_DURATION,
  NATIVE_CALL_BUDGET,
  OPEN_TIMEOUT,
  RECONCILE_ATTEMPTS,
} from "src/utils/constants/defaults";
import { createRunReport } from "src/utils/internal/runtime/createRunReport";
import { ShiftError } from "src/utils/ShiftError";

/**
 * Durable scheduling intent and independent native observations.
 *
 * @example
 * ```ts
 * jobs.background.define();
 * await jobs.background.enable();
 * ```
 */
export class BackgroundController {
  #queue: QueueClient;

  #runner: Runner;

  #adapter: SchedulerAdapter | null;

  #definition: SchedulerDefinition | null = null;

  #diagnostic: (code: DiagnosticCode) => void;

  #state: ValueStore<BackgroundReport>;

  #closed = false;

  constructor(
    queue: QueueClient,
    runner: Runner,
    adapter: SchedulerAdapter | null,
    diagnostic: (code: DiagnosticCode) => void,
  ) {
    this.#queue = queue;
    this.#runner = runner;
    this.#adapter = adapter;
    this.#diagnostic = diagnostic;
    this.#state = new ValueStore<BackgroundReport>(
      Object.freeze({
        status: adapter === null ? "unconfigured" : "uninitialized",
      }),
    );
  }

  /**
   * The scheduling state as an observable value: `unconfigured` without a
   * scheduler, then `uninitialized`, `ready` with the desired intent and the
   * observed registration, or `disposed`.
   *
   * @example
   * ```ts
   * const report = jobs.background.status.get();
   * ```
   */
  status = {
    get: () => this.#state.get(),
    subscribe: (listener: () => void) => this.#state.subscribe(listener),
  };

  /**
   * Installs the native callback. Call it synchronously at the application entry
   * point. It opens no storage, registers nothing and is idempotent for one live
   * Shift. Throws `UNAVAILABLE` without a scheduler.
   *
   * @example
   * ```ts
   * jobs.background.define();
   * ```
   */
  define = () => {
    this.#assertOpen();

    if (this.#definition !== null) {
      return;
    }

    this.#definition = this.#requireAdapter().define({
      registration: { id: `shift:${this.#queue.namespace}` },
      runtime: this.#queue.runtime,
      handle: this.#handle,
      diagnostic: this.#diagnostic,
    });
  };

  /**
   * Stores the intent to be woken, then reconciles the native registration, and
   * resolves with what it observed. The intent survives restarts.
   *
   * @example
   * ```ts
   * const report = await jobs.background.enable();
   * ```
   */
  enable = () => this.#change(true);

  /**
   * Stores the intent not to be woken, then reconciles the native registration.
   *
   * @example
   * ```ts
   * const report = await jobs.background.disable();
   * ```
   */
  disable = () => this.#change(false);

  /**
   * Reconciles the native registration with the stored intent, and takes over
   * registration options that an update changed, such as the interval. Call it on
   * startup after `define()`, when settings change and when the user returns from
   * system settings.
   *
   * @example
   * ```ts
   * const report = await jobs.background.refresh();
   * ```
   */
  refresh = async () => {
    this.#assertOpen();

    const session = await this.#queue.ready();
    const adapter = this.#adapter;

    const intent =
      adapter === null
        ? await session.readSchedulerIntent()
        : await session.adoptRegistrationOptions({
            adapter: adapter.kind,
            signature: adapter.signature,
          });

    return this.#observe(intent, "reconcile");
  };

  /**
   * Reads the native registration without repairing it.
   *
   * @example
   * ```ts
   * const report = await jobs.background.inspect();
   * ```
   */
  inspect = async () => {
    this.#assertOpen();

    const session = await this.#queue.ready();

    return this.#observe(await session.readSchedulerIntent(), "inspect");
  };

  /** @internal The Shift closes its scheduler host when it is disposed. */
  close = () => {
    const definition = this.#definition;

    this.#closed = true;
    this.#definition = null;

    try {
      definition?.dispose();
    } finally {
      this.#state.set(Object.freeze({ status: "disposed" }));
      this.#state.clear();
    }
  };

  #assertOpen = () => {
    this.#queue.assertOpen();

    if (this.#closed) {
      throw new ShiftError({
        code: "DISPOSED",
        message: "The scheduler host is disposed.",
      });
    }
  };

  #handle = async (opportunity: ExecutionOpportunity) => {
    this.#assertOpen();

    const started = this.#queue.runtime.monotonic();

    // A storage that is slow to open is a failed wake, not a finished one.
    const session = await withinBudget(
      this.#queue.runtime,
      this.#queue.ready(),
      Math.min(OPEN_TIMEOUT, opportunity.budget),
      opportunity.signal,
    ).catch((error: Error) => {
      if (error instanceof ShiftError && error.code === "TIMEOUT") {
        throw new ShiftError({
          code: "QUEUE_IO",
          message: "Storage did not open within the native opportunity.",
          cause: error,
        });
      }

      throw error;
    });

    const intent = await withinBudget(
      this.#queue.runtime,
      session.readSchedulerIntent(),
      opportunity.budget - (this.#queue.runtime.monotonic() - started),
      opportunity.signal,
    );

    const remaining =
      opportunity.budget - (this.#queue.runtime.monotonic() - started);

    if (
      opportunity.signal.aborted ||
      remaining <= 0 ||
      !intent.enabled ||
      intent.adapter !== this.#adapter?.kind ||
      intent.signature !== this.#adapter.signature
    ) {
      return createRunReport();
    }

    return this.#runner.service({ ...opportunity, budget: remaining }, intent);
  };

  #requireAdapter = (): SchedulerAdapter => {
    if (this.#adapter === null) {
      throw new ShiftError({
        code: "UNAVAILABLE",
        message:
          "No scheduler is configured. Pass the scheduler option to new Shift() to use background delivery.",
      });
    }

    return this.#adapter;
  };

  #fallback = (issue: string): SchedulerObservation => ({
    availability: "unknown",
    registered: "unknown",
    interval: null,
    inspected: this.#queue.runtime.now(),
    expiration: "soft-only",
    issues: [issue],
  });

  #observe = async (
    intent: SchedulerIntent,
    mode: "reconcile" | "inspect",
  ): Promise<BackgroundReport> => {
    this.#assertOpen();

    if (this.#adapter === null) {
      return this.#state.get();
    }

    const session = await this.#queue.ready();
    const definition = this.#definition;
    let observed = this.#fallback("NOT_DEFINED");

    if (definition !== null) {
      const lease =
        mode === "reconcile"
          ? await session.acquireControlLease({
              holder: this.#queue.runtime.randomUUID(),
              at: this.#queue.runtime.now(),
              duration: CONTROL_LEASE_DURATION,
            })
          : null;

      try {
        if (lease !== null) {
          const deadline = this.#queue.runtime.monotonic() + NATIVE_CALL_BUDGET;

          for (let attempt = 0; attempt < RECONCILE_ATTEMPTS; attempt += 1) {
            intent = await session.readSchedulerIntent();
            observed = await withinBudget(
              this.#queue.runtime,
              definition.reconcile(intent),
              deadline - this.#queue.runtime.monotonic(),
            );

            const current = await session.readSchedulerIntent();

            if (current.revision === intent.revision || this.#closed) {
              break;
            }
          }
        } else {
          observed = await withinBudget(
            this.#queue.runtime,
            definition.inspect(),
            NATIVE_CALL_BUDGET,
          );
        }
      } catch {
        observed = this.#fallback("NATIVE_RECONCILIATION_FAILED");
        this.#diagnostic("NATIVE_RECONCILIATION_FAILED");
      } finally {
        if (lease !== null) {
          await session.releaseControlLease(lease);
        }
      }
    }

    // The desired state may have changed while a non-transactional SDK call ran.
    const current = await session.readSchedulerIntent();

    const issues = [
      ...observed.issues,
      ...(current.revision === intent.revision ? [] : ["INTENT_CHANGED"]),
    ];

    Object.freeze(issues);

    const report: BackgroundReport = Object.freeze({
      status: "ready",
      desired: Object.freeze(current),
      observed: Object.freeze({ ...observed, issues }),
    });

    if (!this.#closed) {
      this.#state.set(report);
    }

    return report;
  };

  #change = async (enabled: boolean) => {
    this.#assertOpen();

    const adapter = this.#requireAdapter();
    const session = await this.#queue.ready();

    const intent = await session.changeSchedulerIntent({
      enabled,
      adapter: adapter.kind,
      signature: adapter.signature,
    });

    return this.#observe(intent, "reconcile");
  };
}
