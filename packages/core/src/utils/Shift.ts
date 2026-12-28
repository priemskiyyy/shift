import * as z from "zod";

import type { Duration } from "src/types/Duration";
import type { JobQueryOptions } from "src/types/JobQueryOptions";
import type { ShiftOptions } from "src/types/ShiftOptions";
import type { StorageReport } from "src/types/StorageReport";
import type { TaskDefinition } from "src/types/TaskDefinition";
import {
  DEFAULT_PAGE_SIZE,
  EXECUTION_BUDGET,
  MAXIMUM_BUDGET,
  MINIMUM_BUDGET,
  RETENTION_PASSES,
} from "src/utils/constants/defaults";
import { HANDLE_LIMIT, NAME_LIMIT } from "src/utils/constants/limits";
import { Diagnostics } from "src/utils/internal/diagnostics/Diagnostics";
import { explainJob } from "src/utils/internal/explanations/explainJob";
import { HandleCache } from "src/utils/internal/handles/HandleCache";
import { JobHandle } from "src/utils/internal/handles/JobHandle";
import { QueryHandle } from "src/utils/internal/handles/QueryHandle";
import { TaskHandle } from "src/utils/internal/handles/TaskHandle";
import { parseQuery } from "src/utils/internal/options/parseQuery";
import { readOptions } from "src/utils/internal/options/readOptions";
import { readRegistry } from "src/utils/internal/options/readRegistry";
import { toMilliseconds } from "src/utils/internal/options/toMilliseconds";
import { OwnerRegistry } from "src/utils/internal/owners/OwnerRegistry";
import { QueueClient } from "src/utils/internal/runtime/QueueClient";
import { Runner } from "src/utils/internal/runtime/Runner";
import { BackgroundController } from "src/utils/internal/scheduling/BackgroundController";
import { counterSchema } from "src/utils/internal/schema/counterSchema";
import { nameSchema } from "src/utils/internal/schema/nameSchema";
import { parseOption } from "src/utils/internal/schema/parseOption";
import { querySchema } from "src/utils/internal/schema/querySchema";
import { ShiftError } from "src/utils/ShiftError";

const pruneOptionsSchema = z.strictObject({
  before: counterSchema,
  limit: querySchema.shape.limit,
});

/**
 * Durable jobs with bounded, explicitly authorized execution.
 *
 * @example
 * ```ts
 * const jobs = new Shift({ namespace: "sync", tasks, queue, runtime });
 * ```
 */
export class Shift<in out TRegistry extends Record<string, TaskDefinition>> {
  #queue: QueueClient;

  #runner: Runner;

  #registry: TRegistry;

  #definitions: Map<string, TRegistry[keyof TRegistry]>;

  #tasks: { [TName in keyof TRegistry]?: TaskHandle<TRegistry[TName]> } = {};

  #jobs = new HandleCache<JobHandle<TRegistry[keyof TRegistry]>>(HANDLE_LIMIT);

  #queries = new HandleCache<QueryHandle<TRegistry[keyof TRegistry]>>(
    HANDLE_LIMIT,
  );

  #retention: number | null = null;

  #stops = 0;

  #disposing: Promise<void> | null = null;

  /**
   * Durable owner generations: scope jobs to an account, then pause or revoke
   * them when it signs out.
   *
   * @example
   * ```ts
   * const owner = await jobs.owners.activate({ key: ["account", id], generation });
   * ```
   */
  owners: OwnerRegistry;

  /**
   * Native background delivery: the durable intent to be woken and the
   * registration that serves it. It needs the `scheduler` option.
   *
   * @example
   * ```ts
   * jobs.background.define();
   * await jobs.background.enable();
   * ```
   */
  background: BackgroundController;

  /**
   * The latest diagnostic events: conditions Shift absorbed instead of
   * throwing, without payloads.
   *
   * @example
   * ```ts
   * const events = jobs.diagnostics.get();
   * ```
   */
  diagnostics: Diagnostics;

  constructor(options: ShiftOptions<TRegistry>) {
    const { namespace, concurrency, capacity, retention } =
      readOptions(options);

    // Without a prototype, a task named "__proto__" or "constructor" is an ordinary key.
    Object.setPrototypeOf(this.#tasks, null);
    this.#retention = retention;

    const { registry, definitions } = readRegistry(
      options.tasks,
      options.network !== undefined,
    );

    this.#registry = registry;
    this.#definitions = definitions;

    this.#queue = new QueueClient({
      queue: options.queue,
      runtime: options.runtime,
      namespace,
      configuration: {
        concurrency,
        capacity,
        installation: options.installation?.identity ?? null,
        requireBinding: options.installation !== undefined,
      },
    });
    this.diagnostics = new Diagnostics(options.runtime);
    this.#runner = new Runner({
      queue: this.#queue,
      definitions: this.#definitions,
      network: options.network ?? null,
      concurrency,
      diagnostic: this.diagnostics.emit,
    });
    this.owners = new OwnerRegistry(this.#queue);
    this.background = new BackgroundController(
      this.#queue,
      this.#runner,
      options.scheduler ?? null,
      this.diagnostics.emit,
    );
  }

  /**
   * The storage adapter and what it reported once open. Read the facts on a
   * device: they are evidence, not configuration.
   *
   * @example
   * ```ts
   * const { kind, facts } = jobs.storage;
   * ```
   */
  get storage(): StorageReport {
    return Object.freeze({
      ...this.#queue.describe(),
      facts: this.#queue.facts(),
    });
  }

  /**
   * Whether storage is `uninitialized`, `opening`, `ready`, `error` or
   * `disposed`, as an observable value. Reading it opens nothing.
   *
   * @example
   * ```ts
   * const unsubscribe = jobs.status.subscribe(() => render(jobs.status.get()));
   * ```
   */
  status = {
    get: () => this.#queue.status.get(),
    subscribe: (listener: () => void) => this.#queue.status.subscribe(listener),
  };

  /**
   * The handle for a registered task. The same name gives the same handle, and
   * an unknown name throws `INVALID_CONFIGURATION`.
   *
   * @example
   * ```ts
   * const queued = await jobs.task("syncPages").enqueue({ collection: "photos" });
   * ```
   */
  task = <TName extends keyof TRegistry>(
    name: TName,
  ): TaskHandle<TRegistry[TName]> => {
    const existing = this.#tasks[name];

    if (existing !== undefined) {
      return existing;
    }

    const definition = this.#registry[name];

    if (definition === undefined) {
      throw new ShiftError({
        code: "INVALID_CONFIGURATION",
        message: `The task "${name.toString()}" is not registered. Add it to the tasks option of new Shift().`,
      });
    }

    const handle = new TaskHandle({
      id: name.toString(),
      definition,
      queue: this.#queue,
      nudge: this.#runner.nudge,
      explain: this.#explain,
    });

    this.#tasks[name] = handle;

    return handle;
  };

  /**
   * A handle for the job with this id, whichever task it belongs to. The handle
   * is passive: nothing is read until `read()` or `subscribe()`.
   *
   * @example
   * ```ts
   * const result = await jobs.job(id).wait();
   * ```
   */
  job = (id: string) =>
    this.#jobs.resolve(
      id,
      () =>
        new JobHandle({
          id,
          queue: this.#queue,
          definition: this.#definition,
          explain: this.#explain,
        }),
    );

  /**
   * A bounded, live page of jobs, newest first unless `order: "oldest"`. Equal
   * options share one handle, and invalid options throw `VALIDATION`.
   *
   * @example
   * ```ts
   * const failed = await jobs.query({ states: ["failed"], limit: 20 }).read();
   * ```
   */
  query = (options: JobQueryOptions = {}) => {
    const query = parseQuery(options);

    return this.#queries.resolve(
      JSON.stringify(query),
      () => new QueryHandle(this.#queue, query, this.#definition),
    );
  };

  /**
   * Opens storage now rather than at the first command. It resolves once storage
   * is open and rejects with the `ShiftError` that kept it from opening. No job
   * runs.
   *
   * @example
   * ```ts
   * await jobs.ready();
   * ```
   */
  ready = async () => {
    await this.#queue.ready();
  };

  /**
   * Opens storage and makes foreground execution a standing request. While the
   * app is active, Shift runs eligible jobs when one is accepted, when the app
   * returns to the foreground, when network evidence changes and once per second.
   * It also prunes old payloads when `retention` is set. Nothing starts by itself,
   * so call it on every launch.
   *
   * @example
   * ```ts
   * await jobs.start();
   * ```
   */
  start = async () => {
    const stops = this.#stops;

    await this.ready();
    this.#queue.assertOpen();

    // stop() was called while storage opened, and the later call wins.
    if (stops !== this.#stops) {
      return;
    }

    this.#runner.start();
    this.#sweep().catch(() => {
      // The sweep reports its own failure as RETENTION_FAILED.
    });
  };

  /**
   * Withdraws the standing foreground request and aborts running foreground
   * executions. It resolves once they have settled their jobs, within a short
   * grace. Queued jobs stay queued.
   *
   * @example
   * ```ts
   * await jobs.stop();
   * ```
   */
  stop = () => {
    this.#stops += 1;

    return this.#runner.stop();
  };

  /**
   * The installation binding, for a queue restored onto another device.
   *
   * @example
   * ```ts
   * await jobs.installation.verify({ identity: await keychain.get("installation") });
   * ```
   */
  installation = {
    /**
     * Binds the queue to an installation. The first identity is persisted and a
     * different one rejects with `INVALID_CONFIGURATION`. When the `installation`
     * option is set, no job is claimed until this runtime has verified.
     */
    verify: async (options: { identity: string }) => {
      const identity = parseOption(nameSchema, options.identity, {
        code: "INVALID_CONFIGURATION",
        message: `installation.verify() needs an identity of 1 to ${NAME_LIMIT} characters.`,
      });

      const session = await this.#queue.ready();

      await session.verifyInstallation(identity);
      this.#queue.binding = identity;
      this.#runner.nudge();
    },
  };

  /**
   * Runs one foreground opportunity: recovers jobs whose lease expired, then runs
   * eligible jobs until the budget (3 to 60 seconds, default 20) or `signal` ends
   * it. While the app is not active it starts nothing and answers with zeros.
   * Rejects with `INVALID_CONFIGURATION` for a budget outside the range and
   * `DISPOSED` after `dispose()`.
   *
   * @example
   * ```ts
   * const report = await jobs.run({ budget: { seconds: 20 } });
   * ```
   */
  run = async (options: { budget?: Duration; signal?: AbortSignal } = {}) => {
    this.#queue.assertOpen();

    const runtime = this.#queue.runtime;

    const budget =
      options.budget === undefined
        ? EXECUTION_BUDGET
        : toMilliseconds(options.budget, "The run budget");

    if (budget < MINIMUM_BUDGET || budget > MAXIMUM_BUDGET) {
      throw new ShiftError({
        code: "INVALID_CONFIGURATION",
        message: `run() needs a budget between ${MINIMUM_BUDGET / 1000} and ${MAXIMUM_BUDGET / 1000} seconds.`,
      });
    }

    return this.#runner.service({
      id: runtime.randomUUID(),
      source: "foreground",
      signal: options.signal ?? runtime.createAbortController().signal,
      budget,
    });
  };

  /**
   * Removes the payloads of succeeded, failed, cancelled and expired jobs settled
   * at or before `before`, in epoch milliseconds. `limit` defaults to 50 and is at
   * most 200: call again until `pruned` is below it.
   *
   * @example
   * ```ts
   * const { pruned } = await jobs.prune({ before: Date.now() - 7 * 86_400_000 });
   * ```
   */
  prune = async (options: { before: number; limit?: number }) => {
    const request = parseOption(pruneOptionsSchema, options, {
      code: "VALIDATION",
      message: "The prune options are not valid.",
    });

    const session = await this.#queue.ready();

    return session.prune({ ...request, at: this.#queue.runtime.now() });
  };

  /**
   * Closes admission, aborts local opportunities and closes handles and storage.
   * Calling it again returns the same promise. Handles created afterwards report
   * `disposed`.
   *
   * @example
   * ```ts
   * await jobs.dispose();
   * ```
   */
  dispose = (): Promise<void> => {
    if (this.#disposing !== null) {
      return this.#disposing;
    }

    let finish: (work: Promise<void>) => void = () => {};

    // Everybody who is told below may dispose again, and gets this same promise.
    this.#disposing = new Promise((resolve) => {
      finish = resolve;
    });

    const background = new Promise<void>((resolve) => {
      resolve(this.background.close());
    });

    background.catch(() => {
      // A scheduler is code of an adapter. The promise below tells what it threw, once everything else is closed.
    });

    for (const name in this.#tasks) {
      this.#tasks[name]?.close();
    }

    for (const job of this.#jobs.values()) {
      job.close();
    }

    for (const query of this.#queries.values()) {
      query.close();
    }

    this.owners.close();
    finish(
      this.#runner
        .stop("all")
        .then(() => this.#queue.close())
        .then(() => background)
        .finally(this.diagnostics.close),
    );
    this.#queue.closeAdmission();

    return this.#disposing;
  };

  #definition = (id: string): TRegistry[keyof TRegistry] | null =>
    this.#definitions.get(id) ?? null;

  // Retention is a bounded sweep per start: a few pages of the oldest settled jobs, never a long write.
  #sweep = async () => {
    if (this.#retention === null) {
      return;
    }

    const runtime = this.#queue.runtime;

    try {
      const session = await this.#queue.ready();

      for (let pass = 0; pass < RETENTION_PASSES; pass += 1) {
        const { pruned } = await session.prune({
          before: runtime.now() - this.#retention,
          limit: DEFAULT_PAGE_SIZE,
          at: runtime.now(),
        });

        if (pruned < DEFAULT_PAGE_SIZE) {
          return;
        }
      }
    } catch (error) {
      if (error instanceof ShiftError && error.code === "DISPOSED") {
        return;
      }

      this.diagnostics.emit("RETENTION_FAILED");
    }
  };

  #explain = (id: string, task?: string) =>
    explainJob({
      id,
      ...(task === undefined ? {} : { task }),
      queue: this.#queue,
      runner: this.#runner,
      definitions: this.#definitions,
      background: this.background.inspect,
    });
}
