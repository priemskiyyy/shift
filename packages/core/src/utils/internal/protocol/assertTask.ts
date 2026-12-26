import type { StoredJob } from "src/types/StoredJob";
import { ShiftError } from "src/utils/ShiftError";

export const assertTask = (job: StoredJob, expected?: string) => {
  if (expected === undefined || job.task.id === expected) {
    return;
  }

  throw new ShiftError({
    code: "TASK_MISMATCH",
    message: "The stored job belongs to a different task.",
  });
};
