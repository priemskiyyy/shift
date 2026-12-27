import type { Duration } from "src/types/Duration";
import type { JobExplanation } from "src/types/JobExplanation";
import type { JobView, SettledJobView } from "src/types/JobView";
import type { TaskDefinition } from "src/types/TaskDefinition";
import type { WaitResult } from "src/types/WaitResult";
import type { QueueClient } from "src/utils/internal/runtime/QueueClient";
import { withinBudget } from "src/utils/common/withinBudget";
import { VALIDATION_TIMEOUT } from "src/utils/constants/defaults";
import { hydrateJob } from "src/utils/internal/handles/hydrateJob";
import { ObservedRecord } from "src/utils/internal/handles/ObservedRecord";
import { toTimerMilliseconds } from "src/utils/internal/options/toTimerMilliseconds";
import { isTerminal } from "src/utils/internal/protocol/isTerminal";
import { parseOption } from "src/utils/internal/schema/parseOption";
import { reasonSchema } from "src/utils/internal/schema/reasonSchema";
import { ShiftError } from "src/utils/ShiftError";

// The runtime condition wait() resolves on, stated once so the result type can name it.
const isSettledView = <TDefinition extends TaskDefinition>(
  view: JobView<TDefinition>,
): view is SettledJobView<TDefinition> =>
  isTerminal(view.state) ||
  view.state === "quarantined" ||
  view.payload === "incompatible";

/**
 * A passive durable job handle.
 *
 * @example
 * ```ts
 * const observed = await job.read();
 * ```
 */
export class JobHandle<TDefinition extends TaskDefinition> {
  #id: string;

  #task: string | undefined;

  #queue: QueueClient;

  #record: ObservedRecord<JobView<TDefinition>>;

  #explain: (id: string, task?: string) => Promise<JobExplanation>;

  constructor(options: {
    id: string;
    queue: QueueClient;
    definition: (task: string) => TDefinition | null;
    explain: (id: string, task?: string) => Promise<JobExplanation>;
    task?: string;
  }) {
    this.#id = options.id;
    this.#task = options.task;
    this.#queue = options.queue;
    this.#explain = options.explain;
    this.#record = new ObservedRecord(
      async () => {
        const session = await options.queue.ready();
        const job = await session.readJob(this.#id, this.#task);

        if (job === null) {
          return null;
        }

        return {
          value: await withinBudget(
            options.queue.runtime,
            hydrateJob(job, options.definition(job.task.id)),
            VALIDATION_TIMEOUT,
          ),
          revision: job.revision.toString(),
        };
      },
      (listener) =>
        options.queue.watch(listener, (change) =>
          change.jobs.includes(options.id),
        ),
      !options.queue.isOpen(),
    );
  }

  /**
   * The id of the job this handle watches.
   *
   * @example
   * ```ts
   * const id = job.id;
   * ```
   */
  get id() {
    return this.#id;
  }

  /**
   * The newest snapshot, synchronously. It is `uninitialized` until `read()` or
   * `subscribe()` loads one.
   *
   * @example
   * ```ts
   * const snapshot = job.get();
   * ```
   */
  get = () => this.#record.get();

  /** @internal True while nothing subscribes; the owning registry may then drop this handle from its cache. */
  idle = () => this.#record.idle();

  /**
   * Loads a fresh snapshot from storage and resolves with it. It never rejects:
   * a failure becomes an `error` snapshot.
   *
   * @example
   * ```ts
   * const snapshot = await job.read();
   * ```
   */
  read = () => this.#record.refresh();

  /**
   * Calls `listener` whenever the snapshot changes and returns the function that
   * stops it. The first subscriber starts watching storage, with a poll while the
   * app is active, and the last one stops. Subscribing never runs the job.
   *
   * @example
   * ```ts
   * const unsubscribe = job.subscribe(() => render(job.get()));
   * ```
   */
  subscribe = (listener: () => void) => this.#record.subscribe(listener);

  /**
   * Why the job is or is not running: its blockers, eligibility, lease and
   * scheduling. It reads storage and runs no application code.
   *
   * @example
   * ```ts
   * const explanation = await job.explain();
   * ```
   */
  explain = () => this.#explain(this.id, this.#task);

  /**
   * Requests cancellation. A queued job is cancelled at once, and a running job
   * is flagged so its handler is aborted and cannot record success. Resolves with
   * a `status` of `requested`, `cancelled-before-start`,
   * `cancelled-after-invocation`, `already-settled` or `missing`. The reason
   * defaults to `user-request`; an invalid one rejects with `VALIDATION`.
   *
   * @example
   * ```ts
   * await job.cancel({ reason: "account-switched" });
   * ```
   */
  cancel = async (options: { reason?: string } = {}) => {
    const reason = parseOption(reasonSchema, options.reason ?? "user-request", {
      code: "VALIDATION",
      message: "The cancellation reason is not valid.",
    });

    const session = await this.#queue.ready();

    const result = await session.requestCancel({
      job: { id: this.id },
      ...(this.#task === undefined ? {} : { task: { id: this.#task } }),
      reason,
      at: this.#queue.runtime.now(),
    });

    await this.read();

    return result;
  };

  /**
   * Resolves when the job succeeds, fails, is cancelled or expires, is
   * quarantined, or has a payload this build cannot read. A missing job or a read
   * error resolves too. Rejects with `CANCELLED` when `signal` aborts, `TIMEOUT`
   * when `timeout` passes and `DISPOSED` when the Shift is disposed. Waiting never
   * cancels the job.
   *
   * @example
   * ```ts
   * const result = await job.wait({ timeout: { seconds: 30 } });
   * ```
   */
  wait = async (
    options: { signal?: AbortSignal; timeout?: Duration } = {},
  ): Promise<WaitResult<JobView<TDefinition>, SettledJobView<TDefinition>>> => {
    this.#queue.assertOpen();

    const timeout =
      options.timeout === undefined
        ? null
        : toTimerMilliseconds(options.timeout, "The wait timeout");

    return new Promise((resolve, reject) => {
      let unsubscribe = () => {};

      let timer: { cancel: () => void } | null = null;
      let settled = false;

      const cleanup = () => {
        unsubscribe();
        timer?.cancel();
        options.signal?.removeEventListener("abort", handleAbort);
      };

      const fail = (error: ShiftError) => {
        if (settled) {
          return;
        }

        settled = true;
        cleanup();
        reject(error);
      };

      const handleAbort = () =>
        fail(
          new ShiftError({
            code: "CANCELLED",
            message: "Waiting was cancelled; the job is unchanged.",
          }),
        );

      const update = () => {
        const observed = this.get();

        if (observed.status === "disposed") {
          fail(
            new ShiftError({
              code: "DISPOSED",
              message: "Shift was disposed while waiting.",
            }),
          );

          return;
        }

        if (
          observed.status === "uninitialized" ||
          observed.status === "loading" ||
          settled
        ) {
          return;
        }

        if (observed.status === "ready") {
          const { value } = observed;

          if (!isSettledView(value)) {
            return;
          }

          settled = true;
          cleanup();
          resolve({ status: "ready", value });

          return;
        }

        settled = true;
        cleanup();
        resolve(observed);
      };

      unsubscribe = this.subscribe(update);
      options.signal?.addEventListener("abort", handleAbort);

      if (timeout !== null) {
        timer = this.#queue.runtime.setTimer(
          () =>
            fail(
              new ShiftError({
                code: "TIMEOUT",
                message: "Waiting timed out; the job is unchanged.",
              }),
            ),
          timeout,
        );
      }

      if (options.signal?.aborted) {
        handleAbort();

        return;
      }

      const { status } = this.get();

      // Both are answers from before the wait, and storage may say something else by now.
      if (status === "error" || status === "missing") {
        this.read().then(update);

        return;
      }

      update();
    });
  };

  /** @internal The owning registry closes handles when the Shift is disposed. */
  close = () => this.#record.close();
}
