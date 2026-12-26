import type { JobBlocker } from "src/types/JobBlocker";
import type { StoredJob } from "src/types/StoredJob";
import type { TaskDefinition } from "src/types/TaskDefinition";

export const getTaskBlockers = (
  definition: TaskDefinition | undefined,
  job: StoredJob,
): JobBlocker[] => {
  if (definition === undefined) {
    return [{ kind: "task", reason: "unavailable" }];
  }

  const { version } = definition.implementation.identity;

  if (version < job.task.version) {
    return [{ kind: "task", reason: "future-version" }];
  }

  if (version > job.task.version) {
    return [{ kind: "task", reason: "migration-required" }];
  }

  return [];
};
