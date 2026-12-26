import type { TaskDefinition } from "src/types/TaskDefinition";
import type { JobHandle } from "src/utils/internal/handles/JobHandle";
import type { ShiftError } from "src/utils/ShiftError";

/**
 * The answer to an enqueue. Nothing is thrown for runtime conditions such as a
 * full queue; `unknown` means the commit may have happened, so enqueue again
 * with the same `request.id` to recover the original job.
 *
 * @example
 * ```ts
 * const queued = await jobs.task("send").enqueue(input);
 *
 * if (queued.status === "rejected") {
 *   return showError(queued.error.code);
 * }
 * ```
 */
export type EnqueueResult<TDefinition extends TaskDefinition> =
  | { status: "accepted"; job: JobHandle<TDefinition> }
  | { status: "rejected"; error: ShiftError }
  | { status: "unknown"; request: { id: string } };
