/** The time `delay` milliseconds after `at`, capped so an extreme delay means "never" instead of overflowing a counter. */
export const delayFrom = (at: number, delay: number) =>
  Math.min(Number.MAX_SAFE_INTEGER, at + delay);
