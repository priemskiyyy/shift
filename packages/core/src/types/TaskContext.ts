import type { SchemaInput } from "src/types/SchemaInput";
import type { SchemaOutput } from "src/types/SchemaOutput";
import type { TaskContextBase } from "src/types/TaskContextBase";
import type { TaskOwner } from "src/types/TaskOwner";
import type { TaskSchema } from "src/types/TaskSchema";

/**
 * What a task handler receives besides its input: a signal, effect keys,
 * progress, and the checkpoint and owner the task declared.
 *
 * @example
 * ```ts
 * task({
 *   checkpoint: z.object({ page: z.number() }),
 *   run: async (input, context) => {
 *     await context.saveCheckpoint({
 *       page: (context.checkpoint?.page ?? 0) + 1,
 *     });
 *   },
 * });
 * ```
 */
export type TaskContext<
  TCheckpoint extends TaskSchema | undefined = undefined,
  TOwned extends boolean = false,
> = TaskContextBase &
  Pick<
    {
      checkpoint: SchemaOutput<TCheckpoint> | undefined;
      saveCheckpoint: (value: SchemaInput<TCheckpoint>) => Promise<void>;
      owner: TaskOwner;
    },
    | (TCheckpoint extends TaskSchema ? "checkpoint" | "saveCheckpoint" : never)
    | (TOwned extends true ? "owner" : never)
  >;
