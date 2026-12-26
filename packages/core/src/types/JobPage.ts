import type { JobView } from "src/types/JobView";
import type { TaskDefinition } from "src/types/TaskDefinition";

/**
 * One bounded page of jobs; `next` is the sequence to continue from, or null on
 * the last page.
 *
 * @example
 * ```ts
 * const { items, next } = page.value;
 * ```
 */
export type JobPage<TDefinition extends TaskDefinition = TaskDefinition> = {
  items: JobView<TDefinition>[];
  next: number | null;
};
