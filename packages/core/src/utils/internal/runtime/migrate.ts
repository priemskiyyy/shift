import type { TaskImplementation } from "src/types/internal/TaskImplementation";
import type { ShiftRuntime } from "src/types/ShiftRuntime";
import type { StoredJob } from "src/types/StoredJob";
import type { QueueSession } from "src/utils/QueueSession";
import { withinBudget } from "src/utils/common/withinBudget";
import { MIGRATION_TIMEOUT } from "src/utils/constants/defaults";
import { captureEnvelope } from "src/utils/internal/json/captureEnvelope";
import { ShiftError } from "src/utils/ShiftError";

export const migrate = async (options: {
  job: StoredJob;
  definition: TaskImplementation;
  session: QueueSession;
  runtime: ShiftRuntime;
  signal: AbortSignal;
}): Promise<StoredJob | null> => {
  const { job, definition, session, runtime, signal } = options;

  if (job.task.version === definition.identity.version) {
    return job;
  }

  if (
    job.task.version > definition.identity.version ||
    job.payload.status !== "retained"
  ) {
    return null;
  }

  const authority =
    job.owner === null ? null : await session.readOwner(job.owner);

  // A revoked generation never runs again, so its claim cancels the job whatever its task version.
  if (
    job.owner !== null &&
    (authority === null || authority.state === "revoked")
  ) {
    return job;
  }

  if (job.owner !== null && authority?.state !== "active") {
    return null;
  }

  let input = job.payload.input;
  let checkpoint = job.payload.checkpoint;

  try {
    for (
      let version = job.task.version;
      version < definition.identity.version;
      version += 1
    ) {
      const migration = definition.migrations[version];

      if (migration === undefined) {
        throw new ShiftError({
          code: "VALIDATION",
          message: "The task migration chain is incomplete.",
        });
      }

      const migrated = await withinBudget(
        runtime,
        Promise.resolve().then(() =>
          migration({
            input: input.kind === "json" ? input.value : undefined,
            checkpoint:
              checkpoint.kind === "json" ? checkpoint.value : undefined,
          }),
        ),
        MIGRATION_TIMEOUT,
        signal,
      );

      if (signal.aborted) {
        return null;
      }

      input = captureEnvelope(migrated.input);
      checkpoint = captureEnvelope(migrated.checkpoint);
    }

    await withinBudget(
      runtime,
      definition.validateInput(input),
      MIGRATION_TIMEOUT,
      signal,
    );

    if (checkpoint.kind !== "absent") {
      await withinBudget(
        runtime,
        definition.validateCheckpoint(checkpoint),
        MIGRATION_TIMEOUT,
        signal,
      );
    }

    if (signal.aborted) {
      return null;
    }

    const result = await session.migrateJob({
      job: { id: job.id, revision: job.revision, version: job.task.version },
      at: runtime.now(),
      version: definition.identity.version,
      input,
      checkpoint,
      policy: definition.policy,
      authority,
    });

    if (result.status !== "applied") {
      return null;
    }

    return result.job;
  } catch (error) {
    const deterministic =
      !(error instanceof ShiftError) || error.code === "VALIDATION";

    if (
      !signal.aborted &&
      deterministic &&
      job.lifecycle.state !== "quarantined"
    ) {
      await session.quarantine({
        job,
        at: runtime.now(),
        code: "MIGRATION_FAILED",
      });
    }

    return null;
  }
};
