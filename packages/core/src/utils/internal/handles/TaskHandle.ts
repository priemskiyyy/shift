import type { EnqueueArguments } from "src/types/EnqueueArguments";
import type { EnqueueResult } from "src/types/EnqueueResult";
import type { JobExplanation } from "src/types/JobExplanation";
import type { JobQueryOptions } from "src/types/JobQueryOptions";
import type { TaskDefinition } from "src/types/TaskDefinition";
import type { QueueClient } from "src/utils/internal/runtime/QueueClient";
import { withinBudget } from "src/utils/common/withinBudget";
import { OPEN_TIMEOUT, SUBMIT_TIMEOUT } from "src/utils/constants/defaults";
import { HANDLE_LIMIT } from "src/utils/constants/limits";
import { HandleCache } from "src/utils/internal/handles/HandleCache";
import { JobHandle } from "src/utils/internal/handles/JobHandle";
import { prepareSubmission } from "src/utils/internal/handles/prepareSubmission";
import { QueryHandle } from "src/utils/internal/handles/QueryHandle";
import { parseQuery } from "src/utils/internal/options/parseQuery";
import { ShiftError } from "src/utils/ShiftError";

/**
 * A registry-bound task; callers never select a result generic.
 *
 * @example
 * ```ts
 * await jobs.task("sync").enqueue(input);
 * ```
 */
export class TaskHandle<TDefinition extends TaskDefinition> {
  #id: string;

  #definition: TDefinition;

  #queue: QueueClient;

  #nudge: () => void;

  #explain: (id: string, task?: string) => Promise<JobExplanation>;

  #jobs = new HandleCache<JobHandle<TDefinition>>(HANDLE_LIMIT);

  #queries = new HandleCache<QueryHandle<TDefinition>>(HANDLE_LIMIT);

  constructor(options: {
    id: string;
    definition: TDefinition;
    queue: QueueClient;
    nudge: () => void;
    explain: (id: string, task?: string) => Promise<JobExplanation>;
  }) {
    this.#id = options.id;
    this.#definition = options.definition;
    this.#queue = options.queue;
    this.#nudge = options.nudge;
    this.#explain = options.explain;
  }

  /**
   * The task's identity: its key in the registry.
   *
   * @example
   * ```ts
   * const id = jobs.task("sync").id;
   * ```
   */
  get id() {
    return this.#id;
  }

  /**
   * Validates the input with the task's schema and stores a job. Runtime
   * conditions are answers, never throws: `accepted` carries the job handle,
   * `rejected` carries a `ShiftError`, and `unknown` means the commit may have
   * happened, so enqueue again with the same `request.id` to recover it.
   *
   * @example
   * ```ts
   * const queued = await jobs.task("sync").enqueue({ collection: "photos" });
   * ```
   */
  enqueue = async (
    ...arguments_: EnqueueArguments<TDefinition>
  ): Promise<EnqueueResult<TDefinition>> => {
    try {
      return await this.#submit(arguments_);
    } catch (error) {
      if (error instanceof ShiftError) {
        return { status: "rejected", error };
      }

      throw error;
    }
  };

  /**
   * A handle for a job of this task. Reading a job of another task reports
   * `TASK_MISMATCH`.
   *
   * @example
   * ```ts
   * const job = jobs.task("sync").job(id);
   * ```
   */
  job = (id: string): JobHandle<TDefinition> =>
    this.#jobs.resolve(
      id,
      () =>
        new JobHandle({
          id,
          queue: this.#queue,
          definition: () => this.#definition,
          task: this.id,
          explain: this.#explain,
        }),
    );

  /**
   * A bounded, live page of this task's jobs, with the options of
   * `jobs.query()` except `task`.
   *
   * @example
   * ```ts
   * const page = await jobs.task("sync").query({ limit: 20 }).read();
   * ```
   */
  query = (
    options: Omit<JobQueryOptions, "task"> = {},
  ): QueryHandle<TDefinition> => {
    const query = parseQuery({ ...options, task: this.id });

    return this.#queries.resolve(
      JSON.stringify(query),
      () => new QueryHandle(this.#queue, query, () => this.#definition),
    );
  };

  /** @internal The Shift closes its task handles when it is disposed. */
  close = () => {
    for (const handle of this.#jobs.values()) {
      handle.close();
    }

    for (const query of this.#queries.values()) {
      query.close();
    }

    this.#jobs.clear();
    this.#queries.clear();
  };

  #submit = async (
    arguments_: EnqueueArguments<TDefinition>,
  ): Promise<EnqueueResult<TDefinition>> => {
    const { command, scope, request, envelope } = await prepareSubmission({
      id: this.id,
      definition: this.#definition,
      queue: this.#queue,
      arguments_,
    });

    const runtime = this.#queue.runtime;

    const session = await withinBudget(
      runtime,
      this.#queue.ready(),
      OPEN_TIMEOUT,
    );

    try {
      // A driver call that never answers must not leave the caller without one.
      const accepted = await withinBudget(
        runtime,
        session.submit({
          ...command,
          timing: { ...command.timing, at: runtime.now() },
        }),
        SUBMIT_TIMEOUT,
      );

      this.#nudge();

      return { status: "accepted", job: this.job(accepted.job.id) };
    } catch (error) {
      if (
        !(error instanceof ShiftError) ||
        (error.code !== "SUBMISSION_UNKNOWN" && error.code !== "TIMEOUT")
      ) {
        throw error;
      }

      const receipt = await withinBudget(
        runtime,
        session.readSubmission(scope, request.id),
        SUBMIT_TIMEOUT,
      ).catch(() => null);

      if (receipt !== null && receipt.fingerprint === envelope) {
        this.#nudge();

        return { status: "accepted", job: this.job(receipt.job.id) };
      }

      return { status: "unknown", request };
    }
  };
}
