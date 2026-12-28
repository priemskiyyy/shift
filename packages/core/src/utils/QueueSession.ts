import type { CandidatePage } from "src/types/CandidatePage";
import type { CandidateScan } from "src/types/CandidateScan";
import type { ClaimRequest } from "src/types/ClaimRequest";
import type { ControlLease } from "src/types/ControlLease";
import type { ExecutionCommand } from "src/types/ExecutionCommand";
import type { CancelRequest } from "src/types/internal/CancelRequest";
import type { QuarantineRequest } from "src/types/internal/QuarantineRequest";
import type { SchedulerIntentChange } from "src/types/internal/SchedulerIntentChange";
import type { ControlLeaseRequest } from "src/types/internal/ControlLeaseRequest";
import type { PruneRequest } from "src/types/internal/PruneRequest";
import type { ExecutingJob } from "src/types/internal/ExecutingJob";
import type { RunningJob } from "src/types/internal/RunningJob";
import type { JobProgress } from "src/types/JobProgress";
import type { JobQuery } from "src/types/JobQuery";
import type { MigrationRequest } from "src/types/MigrationRequest";
import type { MutationResult } from "src/types/MutationResult";
import type { OwnerDescriptor } from "src/types/OwnerDescriptor";
import type { QueueChange } from "src/types/QueueChange";
import type { QueueDatabase } from "src/types/QueueDatabase";
import type { QueueOpenRequest } from "src/types/QueueOpenRequest";
import type { QueueTransaction } from "src/types/QueueTransaction";
import type { RawEnvelope } from "src/types/RawEnvelope";
import type { Settlement } from "src/types/Settlement";
import type { StorageFacts } from "src/types/StorageFacts";
import type { StoredJob } from "src/types/StoredJob";
import type { StoredOwner } from "src/types/StoredOwner";
import type { SubmitRequest } from "src/types/SubmitRequest";
import { isolate } from "src/utils/common/isolate";
import { UNKNOWN_CHANGE } from "src/utils/constants/changes";
import { changeOwner } from "src/utils/internal/commands/changeOwner";
import { claim } from "src/utils/internal/commands/claim";
import { requestCancel } from "src/utils/internal/commands/requestCancel";
import { migrateJob } from "src/utils/internal/commands/migrateJob";
import { quarantineJob } from "src/utils/internal/commands/quarantineJob";
import { pruneJobs } from "src/utils/internal/commands/pruneJobs";
import { verifyInstallation } from "src/utils/internal/commands/verifyInstallation";
import { changeSchedulerIntent } from "src/utils/internal/commands/changeSchedulerIntent";
import { acquireControlLease } from "src/utils/internal/commands/acquireControlLease";
import { adoptRegistrationOptions } from "src/utils/internal/commands/adoptRegistrationOptions";
import { releaseControlLease } from "src/utils/internal/commands/releaseControlLease";
import { openNamespace } from "src/utils/internal/commands/openNamespace";
import { recover } from "src/utils/internal/commands/recover";
import { settle } from "src/utils/internal/commands/settle";
import { submit } from "src/utils/internal/commands/submit";
import { canonicalJson } from "src/utils/internal/json/canonicalJson";
import { advanceCounter } from "src/utils/internal/protocol/advanceCounter";
import { assertTask } from "src/utils/internal/protocol/assertTask";
import { cacheNamespace } from "src/utils/internal/protocol/cacheNamespace";
import { checkAuthority } from "src/utils/internal/protocol/checkAuthority";
import { isFairnessClaim } from "src/utils/internal/protocol/isFairnessClaim";
import { isOutdatedIntent } from "src/utils/internal/protocol/isOutdatedIntent";
import { persistJob } from "src/utils/internal/protocol/persistJob";
import { requireNamespace } from "src/utils/internal/protocol/requireNamespace";
import { trackWrites } from "src/utils/internal/protocol/trackWrites";
import { ShiftError } from "src/utils/ShiftError";

/**
 * Atomic queue commands; a provider must supply genuine database transactions.
 *
 * @example
 * ```ts
 * await session.readJob("job-id");
 * ```
 */
export class QueueSession {
  facts: StorageFacts;

  #database: QueueDatabase;

  #closed = false;

  #closing: Promise<void> | null = null;

  #observers = new Set<{ notify: (change: QueueChange) => void }>();

  #revision = 0;

  constructor(database: QueueDatabase) {
    this.#database = database;
    this.facts = database.facts;
  }

  /**
   * Opens a namespace over a database: creates its record, or adopts new limits
   * and refuses a changed binding requirement. Every adapter ends its `open`
   * here, so the rule is written once.
   */
  static open = async (database: QueueDatabase, request: QueueOpenRequest) => {
    const session = new QueueSession(database);

    try {
      await session.#transaction((transaction) =>
        openNamespace(transaction, request),
      );
    } catch (error) {
      await session.close().catch(() => {
        // What kept it from opening is the answer.
      });

      throw error;
    }

    return session;
  };

  submit = (request: SubmitRequest) =>
    this.#transaction((transaction) => submit(transaction, request));

  claim = (request: ClaimRequest) =>
    this.#transaction((transaction) => claim(transaction, request));

  settle = (request: ExecutionCommand & { outcome: Settlement }) =>
    this.#transaction((transaction) => settle(transaction, request));

  recover = async (request: { at: number; limit: number }) => {
    // A transaction takes the write lock even when it writes nothing, and an idle queue recovers nothing.
    const running = await this.queryJobs({
      states: ["running"],
      order: "oldest",
      limit: 1,
    });

    if (running.length === 0) {
      return 0;
    }

    return this.#transaction((transaction) =>
      recover(transaction, request.at, request.limit),
    );
  };

  changeOwner = (request: {
    owner: OwnerDescriptor;
    action: "activate" | "pause" | "resume" | "revoke";
    at: number;
  }) => this.#transaction((transaction) => changeOwner(transaction, request));

  readJob = (id: string, task?: string) =>
    this.#read(async (transaction) => {
      const job = await transaction.jobs.read(id);

      if (job !== null) {
        assertTask(job, task);
      }

      return job;
    });

  readOwner = (owner: OwnerDescriptor): Promise<StoredOwner | null> =>
    this.#read((transaction) => transaction.owners.read(owner));

  readSubmission = (scope: string, request: string) =>
    this.#read((transaction) => transaction.receipts.read(scope, request));

  queryJobs = (query: JobQuery) =>
    this.#read((transaction) => transaction.jobs.query(query));

  readRevision = () =>
    this.#read(
      async (transaction) => (await requireNamespace(transaction)).revision,
    );

  countPending = () =>
    this.#read((transaction) => transaction.jobs.countPending());

  readNamespace = () => this.#read(requireNamespace);

  inspectJob = (id: string, at: number, task?: string) =>
    this.#read(async (transaction) => {
      const job = await transaction.jobs.read(id);

      if (job === null) {
        return null;
      }

      assertTask(job, task);

      return {
        job,
        namespace: await requireNamespace(transaction),
        owner:
          job.owner === null ? null : await transaction.owners.read(job.owner),
        leases: await transaction.jobs.countLeases(at),
      };
    });

  verifyInstallation = (identity: string) =>
    this.#transaction((transaction) =>
      verifyInstallation(transaction, identity),
    );

  readSchedulerIntent = () =>
    this.#read((transaction) => transaction.scheduler.read());

  queryCandidates = (request: {
    at: number;
    limit: number;
    after?: CandidateScan;
  }): Promise<CandidatePage> =>
    this.#read(async (transaction) => {
      const namespace = await requireNamespace(transaction);
      const order = isFairnessClaim(namespace.claims) ? "oldest" : "priority";

      return transaction.jobs.candidates({
        at: request.at,
        limit: request.limit,
        order,
        after: request.after?.order === order ? request.after : null,
      });
    });

  /** Checks authority without writing, so every running scope can ask on every commit. */
  assertCurrent = (
    request: ExecutionCommand,
  ): Promise<MutationResult<RunningJob>> =>
    this.#read(async (transaction) => {
      const checked = await this.#authorize(transaction, request);

      if (checked.status === "stale") {
        return checked;
      }

      return { status: "applied", job: checked.job };
    });

  authorizeInvocation = async (
    request: ExecutionCommand,
  ): Promise<MutationResult<ExecutingJob>> => {
    const result = await this.#mutateOwned(request, (job) => {
      if (job.lifecycle.phase !== "preparing") {
        throw new ShiftError({
          code: "STALE_LEASE",
          message: "Only a preparing claim may authorize an invocation.",
        });
      }

      if (
        job.timestamps.expires !== null &&
        request.at >= job.timestamps.expires
      ) {
        return { ...job, lifecycle: { state: "expired" } };
      }

      return {
        ...job,
        lifecycle: { ...job.lifecycle, phase: "executing" },
        counts: {
          ...job.counts,
          execution: advanceCounter(job.counts.execution),
        },
        effect: { ...job.effect, outcome: "unknown" },
      };
    });

    if (result.status !== "applied") {
      return result;
    }

    const { job } = result;

    if (job.lifecycle.state === "expired") {
      return { status: "blocked", reason: "expired" };
    }

    return { status: "applied", job: { ...job, lifecycle: job.lifecycle } };
  };

  renew = (
    request: ExecutionCommand & { duration: number },
  ): Promise<MutationResult<RunningJob>> =>
    this.#mutateOwned(request, (job) => ({
      ...job,
      lifecycle: {
        ...job.lifecycle,
        lease: {
          ...job.lifecycle.lease,
          expires: advanceCounter(request.at, request.duration),
        },
      },
    }));

  checkpoint = (
    request: ExecutionCommand & { revision: number; checkpoint: RawEnvelope },
  ): Promise<MutationResult<RunningJob>> =>
    this.#mutateOwned(request, (job) => {
      if (job.checkpoint.revision !== request.revision) {
        throw new ShiftError({
          code: "STALE_LEASE",
          message: "The checkpoint revision changed.",
        });
      }

      if (
        canonicalJson(job.payload.checkpoint) ===
        canonicalJson(request.checkpoint)
      ) {
        return job;
      }

      return {
        ...job,
        payload: { ...job.payload, checkpoint: request.checkpoint },
        checkpoint: {
          ...job.checkpoint,
          revision: advanceCounter(job.checkpoint.revision),
        },
      };
    });

  progress = (
    request: ExecutionCommand & { progress: JobProgress },
  ): Promise<MutationResult<RunningJob>> =>
    this.#mutateOwned(request, (job) => ({
      ...job,
      progress: request.progress,
    }));

  requestCancel = (request: CancelRequest) =>
    this.#transaction((transaction) => requestCancel(transaction, request));

  migrateJob = (request: MigrationRequest) =>
    this.#transaction((transaction) => migrateJob(transaction, request));

  quarantine = (request: QuarantineRequest) =>
    this.#transaction((transaction) => quarantineJob(transaction, request));

  changeSchedulerIntent = (request: SchedulerIntentChange) =>
    this.#transaction((transaction) =>
      changeSchedulerIntent(transaction, request),
    );

  adoptRegistrationOptions = async (
    request: Omit<SchedulerIntentChange, "enabled">,
  ) => {
    // A transaction takes the write lock even when it writes nothing, and most starts find nothing new.
    const intent = await this.readSchedulerIntent();

    if (!isOutdatedIntent(intent, request)) {
      return intent;
    }

    return this.#transaction((transaction) =>
      adoptRegistrationOptions(transaction, request),
    );
  };

  acquireControlLease = (request: ControlLeaseRequest) =>
    this.#transaction((transaction) =>
      acquireControlLease(transaction, request),
    );

  releaseControlLease = (lease: ControlLease) =>
    this.#transaction((transaction) => releaseControlLease(transaction, lease));

  prune = (request: PruneRequest) =>
    this.#transaction((transaction) => pruneJobs(transaction, request));

  /** Calls `listener` after every commit made through this session, with what the commit wrote. */
  observe = (listener: (change: QueueChange) => void) => {
    this.#assertOpen();

    const subscription = { notify: listener };

    this.#observers.add(subscription);

    return () => {
      this.#observers.delete(subscription);
    };
  };

  close = (): Promise<void> => {
    if (this.#closing !== null) {
      return this.#closing;
    }

    this.#closed = true;
    this.#observers.clear();
    this.#closing = this.#database.close();

    return this.#closing;
  };

  #assertOpen = () => {
    if (this.#closed) {
      throw new ShiftError({
        code: "DISPOSED",
        message: "This queue session is closed.",
      });
    }
  };

  #transaction = async <TValue>(
    operation: (transaction: QueueTransaction) => Promise<TValue>,
  ) => {
    this.#assertOpen();

    try {
      const committed = await this.#database.transaction(
        async (transaction) => {
          const writes = trackWrites(transaction);
          const namespace = cacheNamespace(writes.transaction);
          const result = await operation(namespace.transaction);

          return {
            result,
            revision: await namespace.commit(),
            changes: writes.changes(),
          };
        },
      );

      // A command that never touched the namespace record changed nothing observable.
      if (committed.revision !== null) {
        this.#publish(committed.revision, committed.changes);
      }

      return committed.result;
    } catch (error) {
      // A lost acknowledgement may still have committed, so tell observers to look, also when the commit after it told of this revision first.
      if (error instanceof ShiftError && error.code === "SUBMISSION_UNKNOWN") {
        await this.readRevision().then(
          (revision) => {
            this.#revision = revision;
            this.#tell(UNKNOWN_CHANGE);
          },
          () => {},
        );
      }

      throw error;
    }
  };

  #publish = (revision: number, change: QueueChange) => {
    if (revision === this.#revision) {
      return;
    }

    this.#revision = revision;
    this.#tell(change);
  };

  #tell = (change: QueueChange) => {
    for (const observer of [...this.#observers]) {
      isolate(() => observer.notify(change));
    }
  };

  #read = async <TValue>(
    operation: (transaction: QueueTransaction) => Promise<TValue>,
  ) => {
    this.#assertOpen();

    return this.#database.read(operation);
  };

  #authorize = async (
    transaction: QueueTransaction,
    request: ExecutionCommand,
  ): Promise<
    | Awaited<ReturnType<typeof checkAuthority>>
    | { status: "stale"; reason: "scheduling-disabled" | "missing" }
  > => {
    const job = await transaction.jobs.read(request.lease.job.id);

    if (request.scheduler !== undefined) {
      const intent = await transaction.scheduler.read();

      if (
        !intent.enabled ||
        intent.adapter !== request.scheduler.adapter ||
        intent.revision !== request.scheduler.revision
      ) {
        return { status: "stale", reason: "scheduling-disabled" };
      }
    }

    if (job === null) {
      return { status: "stale", reason: "missing" };
    }

    return checkAuthority(transaction, job, request.lease, request.at);
  };

  #mutateOwned = <TJob extends StoredJob>(
    request: ExecutionCommand,
    operation: (job: RunningJob) => TJob,
  ): Promise<MutationResult<StoredJob & Pick<TJob, "lifecycle" | "payload">>> =>
    this.#transaction(async (transaction) => {
      const checked = await this.#authorize(transaction, request);

      if (checked.status === "stale") {
        return checked;
      }

      const next = operation(checked.job);

      if (next === checked.job) {
        return { status: "applied", job: next };
      }

      return {
        status: "applied",
        job: await persistJob(transaction, next, request.at),
      };
    });
}
