import type { RawEnvelope } from "src/types/RawEnvelope";
import type { StoredError } from "src/types/StoredError";

/**
 * How an execution ended, as the queue records it: succeeded, failed, yielded,
 * deferred, interrupted or quarantined.
 *
 * @example
 * ```ts
 * const settlement: Settlement = { status: "yielded", delay: 1000 };
 * ```
 */
export type Settlement =
  | { status: "succeeded"; output: RawEnvelope }
  | { status: "failed"; error: StoredError; retry: number | null }
  | { status: "yielded"; delay: number }
  | { status: "deferred"; reason: string; until: number }
  | { status: "interrupted"; stalled: boolean }
  | { status: "quarantined"; error: StoredError };
