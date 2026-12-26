import type { JsonValue } from "src/types/JsonValue";

/**
 * Upgrades the stored input and checkpoint of a job saved by an older task
 * version.
 *
 * @example
 * ```ts
 * const migrations: Record<number, Migration> = {
 *   1: ({ input }) => ({
 *     input: { value: input },
 *     checkpoint: undefined,
 *   }),
 * };
 * ```
 */
export type Migration = (previous: {
  input: JsonValue | undefined;
  checkpoint: JsonValue | undefined;
}) =>
  | { input: JsonValue | undefined; checkpoint: JsonValue | undefined }
  | Promise<{
      input: JsonValue | undefined;
      checkpoint: JsonValue | undefined;
    }>;
