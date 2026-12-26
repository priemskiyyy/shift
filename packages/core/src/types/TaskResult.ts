import type { SchemaInput } from "src/types/SchemaInput";
import type { TaskSchema } from "src/types/TaskSchema";
import type { TaskContinuation } from "src/utils/internal/tasks/TaskContinuation";

export type TaskResult<TOutput extends TaskSchema | undefined> =
  (TOutput extends TaskSchema ? SchemaInput<TOutput> : void) | TaskContinuation;
