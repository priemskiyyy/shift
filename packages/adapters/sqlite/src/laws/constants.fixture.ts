/* What the docs say in numbers. They are written down here again, so that a changed constant is noticed. */

/** docs/lifecycle.md: a lease lasts 60 seconds. */
export const LEASE = 60_000;

/** docs/tasks.md: a job is queued again after one second at the earliest. */
export const SHORTEST_WAIT = 1000;

/** docs/tasks.md: `defer` waits 30 seconds unless the handler says how long. */
export const DEFERRED = 30_000;

/** docs/tasks.md: after three consecutive stalls the job is quarantined. */
export const STALLS = 3;

/** What the task of the laws asks for. */
export const RETRY = { maxRetries: 2, initial: 5000, max: 8000 };

/** What its server asks for in a `Retry-After`. */
export const RETRY_AFTER = 20_000;

/** The limit of the queue. Small, so that stories get there. */
export const CAPACITY = 5;

export const START = 1_000_000_000_000;
