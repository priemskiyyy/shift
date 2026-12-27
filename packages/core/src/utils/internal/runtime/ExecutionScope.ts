import type { DiagnosticCode } from "src/types/DiagnosticCode";
import type { ExecutionOpportunity } from "src/types/ExecutionOpportunity";
import type { ExecutingJob } from "src/types/internal/ExecutingJob";
import type { ExecutionContext } from "src/types/internal/ExecutionContext";
import type { InvocationResult } from "src/types/internal/InvocationResult";
import type { PreparedTask } from "src/types/internal/PreparedTask";
import type { TaskImplementation } from "src/types/internal/TaskImplementation";
import type { JobProgress } from "src/types/JobProgress";
import type { MutationResult } from "src/types/MutationResult";
import type { RawEnvelope } from "src/types/RawEnvelope";
import type { SchemaValue } from "src/types/SchemaValue";
import type { Settlement } from "src/types/Settlement";
import type { ShiftRuntime } from "src/types/ShiftRuntime";
import type { QueueSession } from "src/utils/QueueSession";
import { assertUnreachable } from "src/utils/common/assertUnreachable";
import { SerialQueue } from "src/utils/common/SerialQueue";
import { withinBudget } from "src/utils/common/withinBudget";
import {
  BUDGET_RESERVE,
  DEFER_DELAY,
  HEARTBEAT_INTERVAL,
  LEASE_DURATION,
  PROGRESS_INTERVAL,
  VALIDATION_TIMEOUT,
  YIELD_DELAY,
} from "src/utils/constants/defaults";
import { captureEnvelope } from "src/utils/internal/json/captureEnvelope";
import { decodeKey } from "src/utils/internal/keys/decodeKey";
import { encodeKey } from "src/utils/internal/keys/encodeKey";
import { toMilliseconds } from "src/utils/internal/options/toMilliseconds";
import { getOwnerId } from "src/utils/internal/protocol/getOwnerId";
import { classifyFailure } from "src/utils/internal/runtime/classifyFailure";
import { deferOptionsSchema } from "src/utils/internal/schema/deferOptionsSchema";
import { parseOption } from "src/utils/internal/schema/parseOption";
import { progressSchema } from "src/utils/internal/schema/progressSchema";
import { TaskContinuation } from "src/utils/internal/tasks/TaskContinuation";
import { ShiftError } from "src/utils/ShiftError";

type ScopeOptions = {
  job: ExecutingJob;
  session: QueueSession;
  definition: TaskImplementation;
  runtime: ShiftRuntime;
  opportunity: ExecutionOpportunity;
  deadline: number;
  /** Other runs used up part of this opportunity first, so outlasting the rest of it says nothing about the handler. */
  isShortened: boolean;
  /** The handler ran out of a shortened opportunity. */
  shortened: () => void;
  physicalSettled: () => void;
  diagnostic: (code: DiagnosticCode) => void;
};

export class ExecutionScope {
  #options: ScopeOptions;

  #controller: AbortController;

  #timedOut = false;

  #invoked = false;

  #timeout: { cancel: () => void } | null = null;

  #checkpoint = new SerialQueue();

  #checkpointFailure: "contract" | "persistence" | null = null;

  #checkpointRevision: number;

  #heartbeat: { cancel: () => void } | null = null;

  #progressTimer: { cancel: () => void } | null = null;

  #progress: JobProgress | null = null;

  #lastProgress = -Infinity;

  constructor(options: ScopeOptions) {
    this.#options = options;
    this.#controller = options.runtime.createAbortController();
    this.#checkpointRevision = options.job.checkpoint.revision;
  }

  abort = () => {
    this.#controller.abort();
  };

  run = async (prepared: PreparedTask): Promise<MutationResult> => {
    const { runtime, opportunity, session, job } = this.#options;
    const { lease } = job.lifecycle;

    const handleAbort = () => this.abort();

    opportunity.signal.addEventListener("abort", handleAbort);

    if (opportunity.signal.aborted) {
      this.abort();
    }

    let unwatch = () => {};

    let outcome: Settlement;

    try {
      if (job.policy.timeout !== null) {
        this.#timeout = runtime.setTimer(this.#expire, job.policy.timeout);
      }

      this.#armHeartbeat();
      unwatch = this.#watchAuthority();
      outcome = await this.#invoke(prepared);
    } catch (error) {
      if (this.#checkpointFailure === "persistence") {
        this.#options.diagnostic("COMPLETION_UNCONFIRMED");

        return { status: "stale", reason: "persistence" };
      }

      const isShortened =
        this.#options.isShortened &&
        !opportunity.signal.aborted &&
        error instanceof ShiftError &&
        error.code === "TIMEOUT";

      if (isShortened) {
        this.#options.shortened();
      }

      const ended =
        isShortened ||
        opportunity.signal.aborted ||
        (error instanceof ShiftError &&
          (error.code === "INTERRUPTED" || error.code === "DISPOSED"));

      outcome = this.#getFailureOutcome(ended);
    } finally {
      if (!this.#invoked) {
        this.#options.physicalSettled();
      }

      this.abort();
      this.#timeout?.cancel();
      this.#heartbeat?.cancel();
      this.#progressTimer?.cancel();
      opportunity.signal.removeEventListener("abort", handleAbort);
      unwatch();
    }

    try {
      return await session.settle({ lease, at: runtime.now(), outcome });
    } catch {
      this.#options.diagnostic("COMPLETION_UNCONFIRMED");

      return { status: "stale", reason: "persistence" };
    }
  };

  #expire = () => {
    if (this.#controller.signal.aborted) {
      return;
    }

    this.#timedOut = true;
    this.#controller.abort();
  };

  #assertLocal = () => {
    if (
      this.#controller.signal.aborted ||
      this.#options.opportunity.signal.aborted
    ) {
      throw new ShiftError({
        code: "INTERRUPTED",
        message: "This execution no longer has local authority.",
      });
    }
  };

  #assertCurrent = async () => {
    this.#assertLocal();

    const result = await this.#options.session.assertCurrent({
      lease: this.#options.job.lifecycle.lease,
      at: this.#options.runtime.now(),
    });

    if (result.status !== "applied") {
      this.abort();

      throw new ShiftError({
        code: "STALE_LEASE",
        message: "Durable execution authority was lost.",
      });
    }

    this.#assertLocal();
  };

  #armHeartbeat = () => {
    if (this.#controller.signal.aborted) {
      return;
    }

    this.#heartbeat = this.#options.runtime.setTimer(() => {
      this.#options.session
        .renew({
          lease: this.#options.job.lifecycle.lease,
          at: this.#options.runtime.now(),
          duration: LEASE_DURATION,
        })
        .then((result) => {
          if (result.status !== "applied") {
            this.abort();

            return;
          }

          this.#armHeartbeat();
        })
        .catch(() => {
          this.abort();
        });
    }, HEARTBEAT_INTERVAL);
  };

  #saveCheckpoint = (value: SchemaValue): Promise<void> => {
    let checkpoint: RawEnvelope | null = null;

    try {
      checkpoint = captureEnvelope(value);
    } catch {
      // The queued save below reports the contract failure once.
    }

    const pending = this.#checkpoint.run(async () => {
      this.#assertLocal();

      if (checkpoint === null) {
        throw new ShiftError({
          code: "VALIDATION",
          message: "The checkpoint is not persistable JSON.",
        });
      }

      await withinBudget(
        this.#options.runtime,
        this.#options.definition.validateCheckpoint(checkpoint),
        VALIDATION_TIMEOUT,
        this.#controller.signal,
      );
      this.#assertLocal();

      const result = await this.#options.session.checkpoint({
        lease: this.#options.job.lifecycle.lease,
        at: this.#options.runtime.now(),
        revision: this.#checkpointRevision,
        checkpoint,
      });

      if (result.status !== "applied") {
        throw new ShiftError({
          code: "STALE_LEASE",
          message: "The checkpoint no longer owns its job.",
        });
      }

      this.#checkpointRevision = result.job.checkpoint.revision;
    });

    pending.catch((error: Error) => {
      this.#checkpointFailure =
        error instanceof ShiftError &&
        (error.code === "VALIDATION" || error.code === "TIMEOUT")
          ? "contract"
          : "persistence";

      if (this.#checkpointFailure === "contract") {
        this.#options.diagnostic("INVALID_CHECKPOINT");
      }

      this.abort();
    });

    return pending;
  };

  #persistProgress = () => {
    this.#progressTimer = null;

    if (this.#controller.signal.aborted || this.#progress === null) {
      return;
    }

    const progress = this.#progress;

    this.#progress = null;
    this.#lastProgress = this.#options.runtime.monotonic();
    this.#options.session
      .progress({
        lease: this.#options.job.lifecycle.lease,
        at: this.#options.runtime.now(),
        progress,
      })
      .catch(() => {
        this.#options.diagnostic("PROGRESS_UNCONFIRMED");
      });
  };

  #reportProgress = (value: JobProgress) => {
    if (this.#controller.signal.aborted) {
      return;
    }

    // Progress is best-effort telemetry: a report that does not validate is dropped, it never fails the job.
    const parsed = progressSchema.safeParse(value);

    if (!parsed.success) {
      this.#options.diagnostic("PROGRESS_UNCONFIRMED");

      return;
    }

    this.#progress = parsed.data;

    if (this.#progressTimer !== null) {
      return;
    }

    const remaining = Math.max(
      0,
      PROGRESS_INTERVAL -
        (this.#options.runtime.monotonic() - this.#lastProgress),
    );

    if (remaining === 0) {
      this.#persistProgress();

      return;
    }

    this.#progressTimer = this.#options.runtime.setTimer(
      this.#persistProgress,
      remaining,
    );
  };

  #context = (): ExecutionContext => ({
    job: { id: this.#options.job.id },
    owner:
      this.#options.job.owner === null
        ? null
        : {
            key: decodeKey(this.#options.job.owner.key),
            generation: this.#options.job.owner.generation,
          },
    signal: this.#controller.signal,
    effect: {
      key: this.#options.job.effect.key,
      derive: (parts) => encodeKey([this.#options.job.effect.key, ...parts]),
    },
    assertCurrent: this.#assertCurrent,
    shouldYield: () =>
      this.#controller.signal.aborted ||
      this.#options.runtime.monotonic() >=
        this.#options.deadline - BUDGET_RESERVE,
    saveCheckpoint: this.#saveCheckpoint,
    reportProgress: this.#reportProgress,
    yield: (options = {}) =>
      new TaskContinuation({
        status: "yielded",
        delay:
          options.delay === undefined
            ? YIELD_DELAY
            : toMilliseconds(options.delay),
      }),
    defer: (options) =>
      new TaskContinuation({
        status: "deferred",
        ...parseOption(
          deferOptionsSchema,
          {
            reason: options.reason,
            until: options.until ?? this.#options.runtime.now() + DEFER_DELAY,
          },
          { code: "VALIDATION", message: "The deferral is not valid." },
        ),
      }),
  });

  #resolveResult = async (result: InvocationResult): Promise<Settlement> => {
    const { job, runtime } = this.#options;

    if (result.status === "returned") {
      return { status: "succeeded", output: result.output };
    }

    if (result.status === "continued") {
      return result.continuation.read();
    }

    if (result.status === "invalid-output") {
      return {
        status: "quarantined",
        error: {
          code: "INVALID_OUTPUT",
          category: "contract",
          occurred: runtime.now(),
        },
      };
    }

    if (result.status === "failed") {
      return classifyFailure({
        job,
        runtime,
        error: result.error,
        signal: this.#controller.signal,
      });
    }

    return assertUnreachable(result);
  };

  #watchAuthority = () => {
    const { runtime, session, job } = this.#options;
    const { lease } = job.lifecycle;

    const ownerId = job.owner === null ? null : getOwnerId(job.owner);

    return session.observe((change) => {
      // Authority is the job record and its owner generation, so no other commit can end it.
      if (
        change.kind === "records" &&
        !change.jobs.includes(job.id) &&
        (ownerId === null || !change.owners.includes(ownerId))
      ) {
        return;
      }

      session
        .assertCurrent({ lease, at: runtime.now() })
        .then((result) => {
          if (result.status !== "applied") {
            this.abort();
          }
        })
        .catch(() => {
          this.abort();
        });
    });
  };

  #invoke = async (prepared: PreparedTask): Promise<Settlement> => {
    const { runtime, job } = this.#options;

    this.#assertLocal();

    if (
      job.timestamps.expires !== null &&
      runtime.now() >= job.timestamps.expires
    ) {
      throw new ShiftError({
        code: "INTERRUPTED",
        message: "The start deadline passed before application entry.",
      });
    }

    const physical = prepared(this.#context());

    this.#invoked = true;
    physical.then(this.#options.physicalSettled, this.#options.physicalSettled);

    const result = await withinBudget(
      runtime,
      physical,
      Math.max(0, this.#options.deadline - runtime.monotonic()),
      this.#controller.signal,
    );

    this.#timeout?.cancel();

    await withinBudget(
      runtime,
      this.#checkpoint.settled(),
      Math.max(0, this.#options.deadline - runtime.monotonic()),
      this.#controller.signal,
    );

    if (this.#checkpointFailure) {
      throw new ShiftError({
        code: "QUEUE_IO",
        message: "An issued checkpoint did not commit.",
      });
    }

    return this.#resolveResult(result);
  };

  // Only a known end of the opportunity is a clean interruption, and running out of what other
  // jobs left of it is one. Anything else, such as outlasting a whole budget or an unexpected
  // error, counts toward crash-loop quarantine.
  #getFailureOutcome = (ended: boolean): Settlement => {
    const { job, runtime, opportunity } = this.#options;

    if (this.#checkpointFailure === "contract") {
      return {
        status: "quarantined",
        error: {
          code: "INVALID_CHECKPOINT",
          category: "contract",
          occurred: runtime.now(),
        },
      };
    }

    if (this.#timedOut) {
      return classifyFailure({
        job,
        runtime,
        error: new ShiftError({
          code: "TIMEOUT",
          message: "The handler exceeded its soft timeout.",
        }),
        signal: opportunity.signal,
      });
    }

    return { status: "interrupted", stalled: !ended };
  };
}
