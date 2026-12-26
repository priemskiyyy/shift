import type { JobView } from "src/types/JobView";
import type { StoredJob } from "src/types/StoredJob";
import type { TaskDefinition } from "src/types/TaskDefinition";
import { summarizeLifecycle } from "src/utils/internal/handles/summarizeLifecycle";
import { decodeKey } from "src/utils/internal/keys/decodeKey";
import { ShiftError } from "src/utils/ShiftError";

// A validated definition witnesses the heterogeneous registry's typed result.
export function hydrateJob<TDefinition extends TaskDefinition>(
  job: StoredJob,
  definition: TDefinition | null,
): Promise<JobView<TDefinition>>;

export async function hydrateJob(
  job: StoredJob,
  definition: TaskDefinition | null,
): Promise<JobView> {
  const ownerKey = job.owner === null ? [] : decodeKey(job.owner.key);

  Object.freeze(ownerKey);

  const identity = {
    id: job.id,
    task: Object.freeze({ ...job.task }),
    revision: job.revision,
    timestamps: Object.freeze({ ...job.timestamps }),
    counts: Object.freeze({ ...job.counts }),
    owner:
      job.owner === null
        ? null
        : Object.freeze({
            key: ownerKey,
            generation: job.owner.generation,
          }),
    effect: Object.freeze({ ...job.effect }),
    progress: job.progress === null ? null : Object.freeze({ ...job.progress }),
  };

  const summary = summarizeLifecycle(job.lifecycle);

  if (job.payload.status === "pruned") {
    return Object.freeze({
      ...identity,
      ...summary,
      payload: "pruned",
      input: null,
      checkpoint: null,
      output: null,
    });
  }

  if (definition === null) {
    return Object.freeze({
      ...identity,
      ...summary,
      payload: "incompatible",
      reason: "task-unavailable",
      input: null,
      checkpoint: null,
      output: null,
    });
  }

  if (job.task.version !== definition.implementation.identity.version) {
    return Object.freeze({
      ...identity,
      ...summary,
      payload: "incompatible",
      reason: "version",
      input: null,
      checkpoint: null,
      output: null,
    });
  }

  // A stored payload that no longer passes its schema is reported, never thrown:
  // one quarantined INVALID_INPUT job must not turn every page it is on into an error.
  const parsed = await definition.implementation
    .hydrate(
      job.payload.input,
      job.payload.checkpoint,
      job.lifecycle.state === "succeeded" ? job.lifecycle.output : null,
    )
    .catch((error: Error) => {
      if (error instanceof ShiftError && error.code === "VALIDATION") {
        return null;
      }

      throw error;
    });

  if (parsed === null) {
    return Object.freeze({
      ...identity,
      ...summary,
      payload: "incompatible",
      reason: "schema",
      input: null,
      checkpoint: null,
      output: null,
    });
  }

  const content = {
    ...identity,
    input: parsed.input,
    checkpoint: parsed.checkpoint,
  };

  if (job.lifecycle.state === "running") {
    return Object.freeze({
      ...content,
      payload: "available",
      state: "running",
      phase: job.lifecycle.phase,
      cancellation:
        job.lifecycle.cancellation === null
          ? null
          : Object.freeze({ ...job.lifecycle.cancellation }),
    });
  }

  const view: JobView =
    job.lifecycle.state === "succeeded"
      ? {
          ...content,
          payload: "available",
          state: "succeeded",
          output: parsed.output,
        }
      : { ...content, payload: "available", ...job.lifecycle };

  // Runtime validation establishes the schema/registry relationship erased by heterogeneous lookup.
  return Object.freeze(view);
}
