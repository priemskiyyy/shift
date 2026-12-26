import type { StoredError } from "src/types/StoredError";

export const failure: StoredError = {
  code: "TASK_FAILED",
  category: "application",
  occurred: 1000,
};
