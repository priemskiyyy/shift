/**
 * A span of time, the sum of its units. Each unit is finite and not negative,
 * and the total is a whole number of milliseconds.
 *
 * @example
 * ```ts
 * const delay: Duration = { minutes: 1, seconds: 30 };
 * ```
 */
export type Duration = {
  milliseconds?: number;
  seconds?: number;
  minutes?: number;
  hours?: number;
  days?: number;
};
