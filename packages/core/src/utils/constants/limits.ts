/** The largest persisted payload, in bytes. */
export const PAYLOAD_LIMIT = 65_536;

/** The longest key part, in characters. */
export const KEY_LIMIT = 1024;

/** The deepest JSON nesting a payload may have. */
export const DEPTH_LIMIT = 32;

/** Job and query handles one cache keeps. */
export const HANDLE_LIMIT = 1000;

/** The most jobs one page may hold. */
export const MAXIMUM_PAGE_SIZE = 200;

/** The most jobs that may run at once. */
export const MAXIMUM_CONCURRENCY = 100;

/** The most jobs a namespace may hold. */
export const MAXIMUM_CAPACITY = 1_000_000;

/** The longest namespace, task id or installation identity, in characters. */
export const NAME_LIMIT = 200;

/** The longest request id or effect key, in characters. */
export const IDENTITY_LIMIT = 1024;

/** The longest cancellation reason, in characters. */
export const REASON_LIMIT = 256;

/** The longest progress unit, in characters. */
export const PROGRESS_UNIT_LIMIT = 64;

/** The longest progress message, in characters. */
export const PROGRESS_MESSAGE_LIMIT = 256;

/** The largest priority magnitude: a priority runs from minus this to plus this. */
export const PRIORITY_LIMIT = 5;

/** The diagnostic events a Shift keeps, newest last; the oldest drops first. */
export const DIAGNOSTIC_LIMIT = 100;

/** The field paths one validation message names. */
export const REPORTED_PATHS = 3;

/** The longest caller-chosen text, in characters, that an error message quotes. */
export const MESSAGE_TEXT_LIMIT = 80;

/** The longest delay a host timer holds, in milliseconds, about 24.8 days: `setTimeout` keeps it in 32 bits and fires at once above it. */
export const TIMER_LIMIT = 2_147_483_647;

/** The most doublings a retry backoff applies, which keeps `initial * 2 ** n` finite whatever the failure count. */
export const BACKOFF_DOUBLINGS = 52;
