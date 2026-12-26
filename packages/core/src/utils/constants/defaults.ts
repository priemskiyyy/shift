/** Milliseconds a claim holds its job before another runner may recover it. */
export const LEASE_DURATION = 60_000;

/** Milliseconds between lease renewals while a handler runs. */
export const HEARTBEAT_INTERVAL = 15_000;

/** Milliseconds one execution opportunity may use unless the caller sets a budget. */
export const EXECUTION_BUDGET = 20_000;

/** The shortest budget, in milliseconds, a caller may give `jobs.run()`. */
export const MINIMUM_BUDGET = 3000;

/** The longest budget, in milliseconds, a caller may give `jobs.run()`. */
export const MAXIMUM_BUDGET = 60_000;

/** Milliseconds kept at the end of an opportunity so durable cleanup can finish. */
export const BUDGET_RESERVE = 2000;

/** Milliseconds a closing queue waits for its storage to finish. */
export const CLOSE_GRACE = 2000;

/** Milliseconds a schema may take to validate a payload. */
export const VALIDATION_TIMEOUT = 5000;

/** Milliseconds between polls for changes another process made. */
export const POLL_INTERVAL = 2000;

/** Milliseconds an enqueue waits for its commit before it answers `unknown`. */
export const SUBMIT_TIMEOUT = 10_000;

/** Milliseconds storage may take to open. */
export const OPEN_TIMEOUT = 5000;

/** Consecutive interrupted runs that saved no progress before a job is quarantined as a crash loop. */
export const STALL_LIMIT = 3;

/** Jobs allowed to run at once when `limits.concurrency` is not set. */
export const DEFAULT_CONCURRENCY = 1;

/** Jobs a namespace holds when `limits.capacity` is not set. */
export const DEFAULT_CAPACITY = 10_000;

/** Jobs per page when a query sets no limit. */
export const DEFAULT_PAGE_SIZE = 50;

/** Milliseconds before the first retry when a task sets no backoff. */
export const DEFAULT_RETRY_INITIAL = 5000;

/** The longest wait, in milliseconds, between retries when a task sets no backoff. */
export const DEFAULT_RETRY_LIMIT = 300_000;

/** Milliseconds a yielded job waits before it is eligible again. */
export const YIELD_DELAY = 1000;

/** Milliseconds a deferred job waits when its handler names no time. */
export const DEFER_DELAY = 30_000;

/** The shortest delay, in milliseconds, before a requeued job is eligible again, so a failing job cannot spin. */
export const MINIMUM_REQUEUE_DELAY = 1000;

/** Milliseconds between persisted progress writes. */
export const PROGRESS_INTERVAL = 1000;

/** Milliseconds between foreground attempts to run waiting jobs. */
export const NUDGE_INTERVAL = 1000;

/** Milliseconds network evidence may take to read. */
export const NETWORK_READ_TIMEOUT = 1000;

/** Milliseconds a task migration step may take. */
export const MIGRATION_TIMEOUT = 1000;

/** Migrations one pass lets run out of time before it leaves the rest for a later one. */
export const SLOW_MIGRATIONS = 3;

/** Milliseconds a handler's deadline sits before the opportunity's, so the job can be settled. */
export const SETTLE_MARGIN = 1000;

/** Expired leases recovered at the start of an opportunity. */
export const RECOVERY_BATCH = 100;

/** Quarantined jobs read per page when a start looks for jobs a newer task version can rescue. */
export const REVIVAL_BATCH = 50;

/** Rows one pass may read. */
export const SCAN_LIMIT = 1000;

/** Rows a pass reads from the queue's head before it goes on where the last one stopped. */
export const SCAN_HEAD = 500;

/** Milliseconds the control lease that serializes scheduler reconciliation lasts. */
export const CONTROL_LEASE_DURATION = 10_000;

/** Times a reconciliation re-reads the scheduler intent before it reports the one it has. */
export const RECONCILE_ATTEMPTS = 3;

/** Milliseconds a native scheduler call may take. */
export const NATIVE_CALL_BUDGET = 5000;

/** Pruning passes one start may run over old payloads. */
export const RETENTION_PASSES = 20;

/** Claims per oldest-first refresh: every Nth claim in a namespace takes the oldest eligible job, so low-priority work is not starved. */
export const FAIRNESS_INTERVAL = 8;
