import type { EnqueueResult } from "src/types/EnqueueResult";
import type { TaskDefinition } from "src/types/TaskDefinition";
import type { JobHandle } from "src/utils/internal/handles/JobHandle";

/**
 * Narrows an enqueue answer to its job handle in tests and fails loudly
 * otherwise.
 *
 * @example
 * ```ts
 * const job = accepted(await jobs.task("send").enqueue(input));
 * ```
 */
export const accepted = <TDefinition extends TaskDefinition>(
  result: EnqueueResult<TDefinition>,
): JobHandle<TDefinition> => {
  if (result.status !== "accepted") {
    const detail =
      result.status === "rejected"
        ? ` (${result.error.code}: ${result.error.message})`
        : "";

    throw new Error(
      `Expected an accepted enqueue but received ${result.status}${detail}.`,
    );
  }

  return result.job;
};
