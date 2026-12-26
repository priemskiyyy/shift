import type { JobPage } from "src/types/JobPage";
import type { JobQuery } from "src/types/JobQuery";
import type { JobView } from "src/types/JobView";
import type { TaskDefinition } from "src/types/TaskDefinition";
import type { QueueClient } from "src/utils/internal/runtime/QueueClient";
import { withinBudget } from "src/utils/common/withinBudget";
import { VALIDATION_TIMEOUT } from "src/utils/constants/defaults";
import { hydrateJob } from "src/utils/internal/handles/hydrateJob";
import { ObservedRecord } from "src/utils/internal/handles/ObservedRecord";

/**
 * A bounded live page, newest first unless `order: "oldest"` is requested.
 *
 * @example
 * ```ts
 * const page = await jobs.query({ limit: 20 }).read();
 * ```
 */
export class QueryHandle<TDefinition extends TaskDefinition> {
  #record: ObservedRecord<JobPage<TDefinition>>;

  // A job's revision changes whenever its record does, so a view of the same revision is still the view.
  #views = new Map<
    string,
    { id: string; revision: number; view: JobView<TDefinition> }
  >();

  constructor(
    queue: QueueClient,
    query: JobQuery,
    definition: (task: string) => TDefinition | null,
  ) {
    this.#record = new ObservedRecord(
      async () => {
        const session = await queue.ready();
        const jobs = await session.queryJobs(query);

        const previous = this.#views;

        const views = await withinBudget(
          queue.runtime,
          Promise.all(
            jobs.map(async (job) => {
              const known = previous.get(job.id);

              if (known?.revision === job.revision) {
                return known;
              }

              return {
                id: job.id,
                revision: job.revision,
                view: await hydrateJob(job, definition(job.task.id)),
              };
            }),
          ),
          VALIDATION_TIMEOUT,
        );

        this.#views = new Map(views.map((entry) => [entry.id, entry]));

        const items = views.map(({ view }) => view);

        const last = jobs.at(-1);

        const next =
          jobs.length === query.limit && last !== undefined
            ? last.sequence
            : null;

        Object.freeze(items);

        return {
          value: Object.freeze({ items, next }),
          revision: jobs.map((job) => `${job.id}:${job.revision}`).join("|"),
        };
      },
      (listener) => queue.watch(listener, (change) => change.jobs.length > 0),
      !queue.isOpen(),
    );
  }

  /**
   * The newest page, synchronously. It is `uninitialized` until `read()` or
   * `subscribe()` loads one.
   *
   * @example
   * ```ts
   * const snapshot = query.get();
   * ```
   */
  get = () => this.#record.get();

  /** @internal True while nothing subscribes; the owning registry may then drop this handle from its cache. */
  idle = () => this.#record.idle();

  /**
   * Loads a fresh page from storage and resolves with it. It never rejects: a
   * failure becomes an `error` snapshot.
   *
   * @example
   * ```ts
   * const snapshot = await query.read();
   * ```
   */
  read = () => this.#record.refresh();

  /**
   * Calls `listener` whenever the page changes and returns the function that
   * stops it. Subscribing never runs a job.
   *
   * @example
   * ```ts
   * const unsubscribe = query.subscribe(() => render(query.get()));
   * ```
   */
  subscribe = (listener: () => void) => this.#record.subscribe(listener);

  /** @internal The owning registry closes handles when the Shift is disposed. */
  close = () => this.#record.close();
}
