import type { TaskImplementation } from "src/types/internal/TaskImplementation";
import type { TaskSchema } from "src/types/TaskSchema";

/**
 * Inferred task metadata; create it with task().
 *
 * @example
 * ```ts
 * const definitions = { sync: task({ version: 1, run }) };
 * ```
 */
export type TaskDefinition<
  TInput extends TaskSchema | undefined = TaskSchema | undefined,
  TOutput extends TaskSchema | undefined = TaskSchema | undefined,
  TCheckpoint extends TaskSchema | undefined = TaskSchema | undefined,
  TOwned extends boolean = boolean,
> = {
  schemas: { input: TInput; output: TOutput; checkpoint: TCheckpoint };
  owned: TOwned;
  implementation: TaskImplementation;
};
