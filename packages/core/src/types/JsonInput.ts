/**
 * What a task schema may accept: JSON data in which a property set to
 * `undefined` is dropped, as `JSON.stringify` does.
 *
 * @example
 * ```ts
 * const input: JsonInput = { page: 1, cursor: undefined };
 * ```
 */
export type JsonInput =
  | null
  | boolean
  | number
  | string
  | JsonInput[]
  | { [key: string]: JsonInput | undefined };
