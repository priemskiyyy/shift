/**
 * Strict JSON data stored by the queue.
 *
 * @example
 * ```ts
 * const input: JsonValue = { page: 1 };
 * ```
 */
export type JsonValue =
  null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
