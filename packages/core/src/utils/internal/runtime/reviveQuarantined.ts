import type { ShiftRuntime } from "src/types/ShiftRuntime";
import type { TaskDefinition } from "src/types/TaskDefinition";
import type { QueueSession } from "src/utils/QueueSession";
import { REVIVAL_BATCH } from "src/utils/constants/defaults";
import { migrate } from "src/utils/internal/runtime/migrate";

/**
 * Gives a job a migration or an input check turned away a second chance, so
 * shipping a fixed migration or a bumped version rescues it. `migrate` leaves
 * a job alone whose task version is the one the running code declares.
 */
export const reviveQuarantined = async (options: {
  session: QueueSession;
  definitions: Map<string, TaskDefinition>;
  runtime: ShiftRuntime;
  signal: AbortSignal;
}) => {
  const { session, definitions, runtime, signal } = options;

  // A job can only have been stored by an older version than the code declares if the code declares more than version 1.
  const versioned = [...definitions.values()].some(
    (definition) => definition.implementation.identity.version > 1,
  );

  if (!versioned) {
    return;
  }

  let after: number | undefined;
  let exhausted = false;

  while (!exhausted && !signal.aborted) {
    const jobs = await session.queryJobs({
      states: ["quarantined"],
      order: "oldest",
      limit: REVIVAL_BATCH,
      ...(after === undefined ? {} : { after }),
    });

    for (const job of jobs) {
      const definition = definitions.get(job.task.id);

      if (
        definition === undefined ||
        job.lifecycle.state !== "quarantined" ||
        (job.lifecycle.error.code !== "MIGRATION_FAILED" &&
          job.lifecycle.error.code !== "INVALID_INPUT")
      ) {
        continue;
      }

      await migrate({
        job,
        definition: definition.implementation,
        session,
        runtime,
        signal,
      });
    }

    const last = jobs.at(-1);

    exhausted = last === undefined || jobs.length < REVIVAL_BATCH;
    after = last?.sequence;
  }
};
