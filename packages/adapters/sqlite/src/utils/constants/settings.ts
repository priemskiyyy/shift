/** Milliseconds SQLite itself waits for another connection before a command fails as busy. */
export const BUSY_TIMEOUT = 3000;

/** Times a connection tries to switch the journal while another connection switches it too. */
export const JOURNAL_ATTEMPTS = 3;

/** `PRAGMA synchronous = FULL`: sync on each commit, which a write-ahead log needs. */
export const SYNCHRONOUS_FULL = 2;

/** `PRAGMA synchronous = EXTRA`: also sync the directory, for the rollback journal. */
export const SYNCHRONOUS_EXTRA = 3;
