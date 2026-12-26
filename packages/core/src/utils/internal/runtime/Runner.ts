import type { CandidateScan } from "src/types/CandidateScan";
import type { DiagnosticCode } from "src/types/DiagnosticCode";
import type { ExecutionOpportunity } from "src/types/ExecutionOpportunity";
import type { ClaimedJob } from "src/types/internal/ClaimedJob";
import type { PreparedTask } from "src/types/internal/PreparedTask";
import type { Reservation } from "src/types/internal/Reservation";
import type { ScanFlow } from "src/types/internal/ScanFlow";
import type { LeaseToken } from "src/types/LeaseToken";
import type { NetworkProvider } from "src/types/NetworkProvider";
import type { RunReport } from "src/types/RunReport";
import type { SchedulerIntent } from "src/types/SchedulerIntent";
import type { Settlement } from "src/types/Settlement";
import type { StoredJob } from "src/types/StoredJob";
import type { TaskDefinition } from "src/types/TaskDefinition";
import type { QueueClient } from "src/utils/internal/runtime/QueueClient";
import type { QueueSession } from "src/utils/QueueSession";
import { withinBudget } from "src/utils/common/withinBudget";
import {
  BUDGET_RESERVE,
  CLOSE_GRACE,
  EXECUTION_BUDGET,
  LEASE_DURATION,
  NETWORK_READ_TIMEOUT,
  NUDGE_INTERVAL,
  RECOVERY_BATCH,
  SCAN_LIMIT,
  SETTLE_MARGIN,
  SLOW_MIGRATIONS,
  VALIDATION_TIMEOUT,
} from "src/utils/constants/defaults";
import { countResult } from "src/utils/internal/runtime/countResult";
import { createRunReport } from "src/utils/internal/runtime/createRunReport";
import { ExecutionScope } from "src/utils/internal/runtime/ExecutionScope";
import { migrate } from "src/utils/internal/runtime/migrate";
import { readRefusal } from "src/utils/internal/runtime/readRefusal";
import { Reservations } from "src/utils/internal/runtime/Reservations";
import { reviveQuarantined } from "src/utils/internal/runtime/reviveQuarantined";
import { ScanPosition } from "src/utils/internal/runtime/ScanPosition";
import { ShiftError } from "src/utils/ShiftError";

// A released lease cannot stop application JavaScript. Keep reservations across
// instance disposal while that JavaScript still runs in this process.
const reservations = new Reservations();

type ExecuteOptions = {
  candidate: StoredJob;
  opportunity: ExecutionOpportunity;
  deadline: number;
  report: RunReport;
  intent: SchedulerIntent | null;
  order: "priority" | "oldest";
  flow: ScanFlow;
};

type RunClaimOptions = Omit<ExecuteOptions, "candidate"> & {
  job: StoredJob;
  definition: TaskDefinition;
  session: QueueSession;
  reservation: Reservation;
};

type PrepareOptions = Pick<
  RunClaimOptions,
  "definition" | "session" | "opportunity" | "deadline" | "report"
> & { job: ClaimedJob; lease: LeaseToken };

export class Runner {
  #queue: QueueClient;

  #definitions: Map<string, TaskDefinition>;

  #network: NetworkProvider | null;

  #concurrency: number;

  #diagnostic: (code: DiagnosticCode) => void;

  #opportunities = new Map<AbortController, "foreground" | "native">();

  #running = new Map<Promise<RunReport>, ExecutionOpportunity["source"]>();

  #draining = new Map<Promise<void>, ExecutionOpportunity["source"]>();

  /** The sequence of the last quarantined job that got its second chance, or `null` once all of them did. */
  #revival: number | null = 0;

  /** Jobs whose migration ran out of time. They let the others go first until a pass came to all of them. */
  #postponed = new Set<string>();

  #position = new ScanPosition();

  #demand = false;

  #foreground = false;

  #timer: { cancel: () => void } | null = null;

  #listeners: Array<() => void> = [];

  constructor(options: {
    queue: QueueClient;
    definitions: Map<string, TaskDefinition>;
    network: NetworkProvider | null;
    concurrency: number;
    diagnostic: (code: DiagnosticCode) => void;
  }) {
    this.#queue = options.queue;
    this.#definitions = options.definitions;
    this.#network = options.network;
    this.#concurrency = options.concurrency;
    this.#diagnostic = options.diagnostic;
  }

  inspect = (job: StoredJob) => ({
    physical: { available: this.#hasCapacity(job) },
    foreground: {
      requested: this.#demand,
      state: this.#queue.runtime.appState(),
    },
  });

  service = (
    source: ExecutionOpportunity,
    intent: SchedulerIntent | null = null,
  ): Promise<RunReport> => {
    this.#queue.assertOpen();

    const runtime = this.#queue.runtime;
    const controller = runtime.createAbortController();
    const abort = () => controller.abort();
    const opportunity = { ...source, signal: controller.signal };
    const deadline = runtime.monotonic() + source.budget;
    const report = createRunReport();

    source.signal.addEventListener("abort", abort);

    const unwatch =
      source.source === "foreground"
        ? runtime.subscribeAppState(() => {
            if (runtime.appState() !== "active") {
              controller.abort();
            }
          })
        : () => {};

    if (source.signal.aborted) {
      controller.abort();
    }

    this.#opportunities.set(controller, source.source);

    const drain = this.#drain(opportunity, deadline, report, intent);

    // Remember the drain itself, so stop() can wait for the jobs it started to settle after the report was handed back.
    const settling = drain.then(
      () => {},
      () => {},
    );

    this.#draining.set(settling, source.source);
    settling.then(() => {
      this.#draining.delete(settling);
    });

    const work = withinBudget(runtime, drain, source.budget, controller.signal)
      .catch((error: Error) => {
        if (
          !(error instanceof ShiftError) ||
          (error.code !== "INTERRUPTED" && error.code !== "TIMEOUT")
        ) {
          throw error;
        }
      })
      .then(() => Object.freeze({ ...report }))
      .finally(() => {
        controller.abort();
        source.signal.removeEventListener("abort", abort);
        unwatch();
        this.#opportunities.delete(controller);
        this.#running.delete(work);
      });

    this.#running.set(work, source.source);

    return work;
  };

  nudge = () => {
    if (
      !this.#demand ||
      this.#foreground ||
      this.#queue.runtime.appState() !== "active"
    ) {
      return;
    }

    this.#foreground = true;

    const runtime = this.#queue.runtime;

    this.service({
      id: runtime.randomUUID(),
      source: "foreground",
      signal: runtime.createAbortController().signal,
      budget: EXECUTION_BUDGET,
    })
      .catch(() => {
        this.#diagnostic("FOREGROUND_FAILED");
      })
      .finally(() => {
        this.#foreground = false;
        this.#arm();
      });
  };

  start = () => {
    if (this.#demand) {
      return;
    }

    this.#demand = true;
    this.#listeners = [
      this.#queue.runtime.subscribeAppState(() => {
        if (this.#queue.runtime.appState() !== "active") {
          this.#abortForeground();
        }

        this.nudge();
        this.#arm();
      }),
      ...(this.#network === null ? [] : [this.#network.subscribe(this.nudge)]),
    ];
    this.nudge();
  };

  stop = async (aborting: "foreground" | "all" = "foreground") => {
    this.#demand = false;
    this.#timer?.cancel();
    this.#timer = null;

    for (const unsubscribe of this.#listeners) {
      unsubscribe();
    }

    this.#listeners = [];

    if (aborting === "all") {
      for (const controller of this.#opportunities.keys()) {
        controller.abort();
      }
    }

    this.#abortForeground();

    // stop() does not wait for a native callback the system granted.
    const owned = <TResult>(
      tracked: Map<Promise<TResult>, ExecutionOpportunity["source"]>,
    ) =>
      [...tracked.keys()].filter(
        (promise) =>
          aborting === "all" || tracked.get(promise) === "foreground",
      );

    await Promise.allSettled(owned(this.#running));

    // Bounded, like the rest of disposal.
    await withinBudget(
      this.#queue.runtime,
      Promise.allSettled(owned(this.#draining)),
      CLOSE_GRACE,
    ).catch(() => {});
  };

  #hasEnded = (opportunity: ExecutionOpportunity, deadline: number) =>
    opportunity.signal.aborted ||
    this.#queue.runtime.monotonic() >= deadline ||
    (opportunity.source === "foreground" &&
      this.#queue.runtime.appState() !== "active");

  #assertOpportunity = (
    opportunity: ExecutionOpportunity,
    deadline: number,
  ) => {
    if (this.#hasEnded(opportunity, deadline)) {
      throw new ShiftError({
        code: "INTERRUPTED",
        message: "The execution opportunity ended.",
      });
    }
  };

  #hasCapacity = (job: StoredJob) =>
    reservations.hasCapacity(this.#queue.namespace, job, this.#concurrency);

  #networkSatisfied = async (
    job: StoredJob,
    opportunity: ExecutionOpportunity,
    flow: ScanFlow,
  ): Promise<boolean> => {
    const required = job.policy.constraints.network;

    if (required === null) {
      return true;
    }

    if (this.#network === null || flow.networkFailed) {
      return false;
    }

    try {
      const evidence = await withinBudget(
        this.#queue.runtime,
        this.#network.read(),
        NETWORK_READ_TIMEOUT,
        opportunity.signal,
      );

      return evidence[required] === true;
    } catch {
      flow.networkFailed = true;
      this.#diagnostic("CONDITION_UNAVAILABLE");

      return false;
    }
  };

  #assertBeforeReserve = (
    opportunity: ExecutionOpportunity,
    deadline: number,
  ) => this.#assertOpportunity(opportunity, deadline - BUDGET_RESERVE);

  #execute = async (options: ExecuteOptions) => {
    const { candidate, opportunity, deadline, flow } = options;
    const definition = this.#definitions.get(candidate.task.id);

    if (definition === undefined || !this.#hasCapacity(candidate)) {
      return;
    }

    // The slot is held from here, so a candidate scanned later cannot take it from one scanned earlier.
    const reservation = reservations.reserve(this.#queue.namespace, candidate);

    try {
      const session = await this.#queue.ready();

      // The types promise an owned handler its owner, and a job queued before the task became owned has none.
      if (definition.owned && candidate.owner === null) {
        countResult(
          await session.quarantine({
            job: candidate,
            at: this.#queue.runtime.now(),
            code: "OWNER_REQUIRED",
          }),
          options.report,
        );

        return;
      }

      if (candidate.task.version < definition.implementation.identity.version) {
        if (
          flow.slowMigrations >= SLOW_MIGRATIONS ||
          this.#postponed.has(candidate.id)
        ) {
          return;
        }
      }

      const migrated = await migrate({
        job: candidate,
        definition: definition.implementation,
        session,
        runtime: this.#queue.runtime,
        signal: opportunity.signal,
      });

      if (migrated.status === "slow") {
        flow.slowMigrations += 1;
        this.#postponed.add(candidate.id);
      }

      this.#assertBeforeReserve(opportunity, deadline);

      if (migrated.status !== "ready") {
        return;
      }

      const { job } = migrated;

      if (!(await this.#networkSatisfied(job, opportunity, flow))) {
        return;
      }

      this.#assertBeforeReserve(opportunity, deadline);

      await this.#runClaim({
        ...options,
        job,
        definition,
        session,
        reservation,
      });
    } finally {
      reservation.complete = true;

      if (reservation.physical) {
        this.#diagnostic("PHYSICAL_EXECUTION_UNRESOLVED");
      }

      reservation.release();
    }
  };

  #prepare = async (options: PrepareOptions): Promise<PreparedTask | null> => {
    const { job, definition, session, opportunity, deadline, report, lease } =
      options;

    const runtime = this.#queue.runtime;

    try {
      this.#assertBeforeReserve(opportunity, deadline);

      const prepared = await withinBudget(
        runtime,
        definition.implementation.prepareExecution(
          job.payload.input,
          job.payload.checkpoint,
        ),
        Math.min(VALIDATION_TIMEOUT, deadline - runtime.monotonic()),
        opportunity.signal,
      );

      this.#assertBeforeReserve(opportunity, deadline);

      return prepared;
    } catch (error) {
      const interrupted =
        opportunity.signal.aborted ||
        (error instanceof ShiftError &&
          (error.code === "INTERRUPTED" || error.code === "TIMEOUT"));

      const outcome: Settlement = interrupted
        ? { status: "interrupted", stalled: false }
        : {
            status: "quarantined",
            error: {
              code: "INVALID_INPUT",
              category: "contract",
              occurred: runtime.now(),
            },
          };

      countResult(
        await session.settle({ lease, at: runtime.now(), outcome }),
        report,
      );

      return null;
    }
  };

  #runClaim = async (options: RunClaimOptions) => {
    const { job, definition, session, reservation, opportunity, deadline } =
      options;

    const { report, intent, order, flow } = options;
    const runtime = this.#queue.runtime;

    const claimed = await session.claim({
      job,
      task: job.task,
      runner: { id: opportunity.id },
      execution: { id: runtime.randomUUID() },
      at: runtime.now(),
      duration: LEASE_DURATION,
      order,
      ...(intent === null ? {} : { scheduler: intent }),
      ...(this.#queue.binding === null
        ? {}
        : { installation: { identity: this.#queue.binding } }),
    });

    if (claimed.status !== "applied") {
      readRefusal(claimed, flow);

      return;
    }

    const lease = claimed.job.lifecycle.lease;

    const prepared = await this.#prepare({
      definition,
      session,
      opportunity,
      deadline,
      report,
      job: claimed.job,
      lease,
    });

    if (prepared === null) {
      return;
    }

    const authorized = await session.authorizeInvocation({
      lease,
      at: runtime.now(),
      ...(intent === null ? {} : { scheduler: intent }),
    });

    if (authorized.status === "stale") {
      countResult(
        await session.settle({
          lease,
          at: runtime.now(),
          outcome: { status: "interrupted", stalled: false },
        }),
        report,
      );

      return;
    }

    if (authorized.status !== "applied") {
      return;
    }

    // The final local authority check occurs inside ExecutionScope immediately
    // before calling application code, including after the authorization await.
    reservation.physical = true;
    report.started += 1;

    const remaining = deadline - runtime.monotonic();

    const scope = new ExecutionScope({
      job: authorized.job,
      session,
      definition: definition.implementation,
      runtime,
      opportunity,
      deadline: deadline - SETTLE_MARGIN,
      isShortened:
        flow.shared && remaining < opportunity.budget - BUDGET_RESERVE,
      physicalSettled: () => {
        reservation.physical = false;
        reservation.release();
      },
      diagnostic: this.#diagnostic,
    });

    countResult(await scope.run(prepared), report);
    flow.shared = true;
  };

  #drain = async (
    opportunity: ExecutionOpportunity,
    deadline: number,
    report: RunReport,
    intent: SchedulerIntent | null,
  ) => {
    const session = await this.#queue.ready();

    this.#assertOpportunity(opportunity, deadline);
    await session.recover({
      at: this.#queue.runtime.now(),
      limit: RECOVERY_BATCH,
    });

    const active = new Set<Promise<void>>();

    const flow: ScanFlow = {
      stop: false,
      rescan: false,
      networkFailed: false,
      slowMigrations: 0,
      shared: false,
    };

    // New code may carry the migration a quarantined job was waiting for, and the code only changes when the process restarts.
    if (this.#revival !== null) {
      this.#revival = await reviveQuarantined({
        session,
        definitions: this.#definitions,
        runtime: this.#queue.runtime,
        signal: opportunity.signal,
        flow,
        after: this.#revival,
      });
    }

    let scanned = 0;
    let scan: CandidateScan | null = null;

    this.#position.restart();

    // An opportunity that ends still waits for the executions it started to settle their jobs, so disposal cannot close storage under them.
    try {
      while (scanned < SCAN_LIMIT && !flow.stop) {
        this.#assertOpportunity(opportunity, deadline - BUDGET_RESERVE);

        const page = await session.queryCandidates({
          at: this.#queue.runtime.now(),
          limit: 1,
          ...(scan === null ? {} : { after: scan }),
        });

        const reached =
          page.next === null ? null : { ...page.next, order: page.order };

        this.#assertOpportunity(opportunity, deadline - BUDGET_RESERVE);
        scanned += page.jobs.length + page.unreadable;

        if (page.unreadable > 0) {
          this.#diagnostic("UNREADABLE_QUEUE_ROW");
        }

        for (const candidate of page.jobs) {
          this.#assertOpportunity(opportunity, deadline - BUDGET_RESERVE);

          // A claim in flight holds its slot until the job settles or the claim is refused, so wait for it instead of skipping this candidate for the rest of the scan.
          while (
            active.size > 0 &&
            reservations.isFull(this.#queue.namespace, this.#concurrency)
          ) {
            await Promise.race(active);
          }

          if (flow.stop) {
            break;
          }

          const pending = this.#execute({
            candidate,
            opportunity,
            deadline,
            report,
            intent,
            order: page.order,
            flow,
          }).catch((error: Error) => {
            if (
              !(error instanceof ShiftError) ||
              error.code !== "INTERRUPTED"
            ) {
              this.#diagnostic("EXECUTION_UNCONFIRMED");
              report.infrastructure += 1;
            }
          });

          active.add(pending);
          pending.then(() => {
            active.delete(pending);
          });
        }

        await this.#queue.runtime.yieldToHost();
        scan = this.#position.advance(page.order, reached);

        if (page.next === null) {
          await Promise.all(active);

          if (flow.slowMigrations < SLOW_MIGRATIONS) {
            this.#postponed.clear();
          }

          // A claim refused for fairness raced with another claim: start over from the best job.
          if (!flow.rescan || flow.stop) {
            break;
          }

          flow.rescan = false;
          scan = null;
          this.#position.restart();
        }
      }
    } finally {
      await Promise.all(active);
    }

    report.remaining = await session.countPending();
  };

  #abortForeground = () => {
    for (const [controller, source] of this.#opportunities) {
      if (source === "foreground") {
        controller.abort();
      }
    }
  };

  #arm = () => {
    this.#timer?.cancel();
    this.#timer = null;

    if (!this.#demand || this.#queue.runtime.appState() !== "active") {
      return;
    }

    this.#timer = this.#queue.runtime.setTimer(this.nudge, NUDGE_INTERVAL);
  };
}
