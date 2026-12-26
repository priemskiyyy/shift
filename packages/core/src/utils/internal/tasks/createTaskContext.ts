import type { ExecutionContext } from "src/types/internal/ExecutionContext";
import type { SchemaValue } from "src/types/SchemaValue";
import type { TaskContext } from "src/types/TaskContext";
import type { TaskContextBase } from "src/types/TaskContextBase";
import type { TaskSchema } from "src/types/TaskSchema";

// Only a declared checkpoint schema adds checkpoint methods, and only an owned
// task sees its owner. The declaration and already-validated state are passed
// together by the task's own closure.
export function createTaskContext<
  TCheckpoint extends TaskSchema | undefined,
  TOwned extends boolean,
>(
  context: ExecutionContext,
  schema: TCheckpoint,
  checkpoint: SchemaValue,
  owned: TOwned,
): TaskContext<TCheckpoint, TOwned>;

export function createTaskContext(
  context: ExecutionContext,
  schema: TaskSchema | undefined,
  checkpoint: SchemaValue,
  owned: boolean,
): TaskContextBase {
  const { saveCheckpoint, owner, ...base } = context;

  return Object.freeze({
    ...base,
    ...(schema === undefined ? {} : { checkpoint, saveCheckpoint }),
    ...(owned ? { owner } : {}),
  });
}
