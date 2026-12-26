import type { ShiftRuntime } from "src/types/ShiftRuntime";
import type { TaskDefinition } from "src/types/TaskDefinition";
import type { ScanFlow } from "src/types/internal/ScanFlow";
import type { QueueSession } from "src/utils/QueueSession";
import { REVIVAL_BATCH, SLOW_MIGRATIONS } from "src/utils/constants/defaults";
import { migrate } from "src/utils/internal/runtime/migrate";

/**
 * Gives a job a migration or an input check turned away a second chance, so
 * shipping a fixed migration or a bumped version rescues it. `migrate` leaves
 * a job alone whose task version is the one the running code declares. Answers
 * where a later pass goes on, or `null` once every job had its chance.
 */
export const reviveQuarantined = async (options: {
  session: QueueSession;
  definitions: Map<string, TaskDefinition>;
  runtime: ShiftRuntime;
  signal: AbortSignal;
  flow: ScanFlow;
  after: number;
}): Promise<number | null> => {
  const { session, definitions, runtime, signal, flow } = options;

  // A job can only have been stored by an older version than the code declares if the code declares more than version 1.
  const versioned = [...definitions.values()].some(
    (definition) => definition.implementation.identity.version > 1,
  );

  if (!versioned) {
    return null;
  }

  let { after } = options;
  let exhausted = false;

  while (!exhausted) {
    const jobs = await session.queryJobs({
      states: ["quarantined"],
      order: "oldest",
      limit: REVIVAL_BATCH,
      after,
    });

    for (const job of jobs) {
      if (signal.aborted || flow.slowMigrations >= SLOW_MIGRATIONS) {
        return after;
      }

      const definition = definitions.get(job.task.id);

      if (
        definition !== undefined &&
        job.lifecycle.state === "quarantined" &&
        (job.lifecycle.error.code === "MIGRATION_FAILED" ||
          job.lifecycle.error.code === "INVALID_INPUT")
      ) {
        const answer = await migrate({
          job,
          definition: definition.implementation,
          session,
          runtime,
          signal,
        });

        // Cut off, so this job still has its chance.
        if (signal.aborted) {
          return after;
        }

        if (answer.status === "slow") {
          flow.slowMigrations += 1;
        }
      }

      after = job.sequence;
    }

    exhausted = jobs.length < REVIVAL_BATCH;
  }

  return null;
};
