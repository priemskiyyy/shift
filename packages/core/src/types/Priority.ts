/**
 * Higher runs first; the queue accepts exactly this range.
 *
 * @example
 * ```ts
 * await jobs.task("upload").enqueue(input, { priority: 2 });
 * ```
 */
export type Priority = -5 | -4 | -3 | -2 | -1 | 0 | 1 | 2 | 3 | 4 | 5;
