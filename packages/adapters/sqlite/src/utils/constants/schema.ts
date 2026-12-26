/** The queue protocol this engine reads and writes; any other stamped version is refused, never upgraded. */
export const SCHEMA_VERSION = 1;

/** Projections are indexed; JSON envelopes are decoded only for selected rows. */
const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS shift_schema (
  singleton INTEGER PRIMARY KEY CHECK(singleton = 1), version INTEGER NOT NULL
);
INSERT OR IGNORE INTO shift_schema(singleton, version) VALUES(1, ${SCHEMA_VERSION});
CREATE TABLE IF NOT EXISTS shift_namespaces (
  namespace TEXT PRIMARY KEY, record TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS shift_jobs (
  namespace TEXT NOT NULL, id TEXT NOT NULL, sequence INTEGER NOT NULL,
  task TEXT NOT NULL, version INTEGER NOT NULL CHECK(version > 0),
  state TEXT NOT NULL CHECK(state IN ('queued','blocked','running','succeeded','failed','cancelled','expired','quarantined')),
  eligible INTEGER NOT NULL, priority INTEGER NOT NULL CHECK(priority BETWEEN -5 AND 5),
  owner_key TEXT, owner_generation TEXT,
  lease_expires INTEGER, lease_runner TEXT, execution TEXT,
  fence INTEGER NOT NULL CHECK(fence >= 0),
  payload TEXT NOT NULL CHECK(payload IN ('retained','pruned')),
  settled INTEGER, record TEXT NOT NULL,
  PRIMARY KEY(namespace, id), UNIQUE(namespace, sequence),
  FOREIGN KEY(namespace) REFERENCES shift_namespaces(namespace),
  FOREIGN KEY(namespace, owner_key, owner_generation) REFERENCES shift_owners(namespace, owner_key, generation),
  CHECK((owner_key IS NULL) = (owner_generation IS NULL)),
  CHECK((state = 'running') = (lease_expires IS NOT NULL AND lease_runner IS NOT NULL AND execution IS NOT NULL)),
  CHECK(payload <> 'pruned' OR state IN ('succeeded','failed','cancelled','expired'))
);
CREATE INDEX IF NOT EXISTS shift_jobs_ready ON shift_jobs(namespace, state, priority DESC, eligible, sequence);
CREATE INDEX IF NOT EXISTS shift_jobs_oldest ON shift_jobs(namespace, state, sequence);
CREATE INDEX IF NOT EXISTS shift_jobs_task ON shift_jobs(namespace, task, sequence);
DROP INDEX IF EXISTS shift_jobs_leases;
DROP INDEX IF EXISTS shift_jobs_settled;
CREATE INDEX IF NOT EXISTS shift_jobs_unpruned ON shift_jobs(namespace, settled) WHERE payload = 'retained' AND settled IS NOT NULL;
CREATE INDEX IF NOT EXISTS shift_jobs_owner ON shift_jobs(namespace, owner_key, owner_generation, sequence) WHERE owner_key IS NOT NULL;
CREATE TABLE IF NOT EXISTS shift_owners (
  namespace TEXT NOT NULL, owner_key TEXT NOT NULL, generation TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('active','paused','revoked')), record TEXT NOT NULL,
  PRIMARY KEY(namespace, owner_key, generation),
  FOREIGN KEY(namespace) REFERENCES shift_namespaces(namespace)
);
CREATE UNIQUE INDEX IF NOT EXISTS shift_owner_current ON shift_owners(namespace, owner_key) WHERE state IN ('active','paused');
CREATE TABLE IF NOT EXISTS shift_receipts (
  namespace TEXT NOT NULL, scope TEXT NOT NULL, request TEXT NOT NULL,
  job TEXT NOT NULL, record TEXT NOT NULL,
  PRIMARY KEY(namespace, scope, request),
  FOREIGN KEY(namespace, job) REFERENCES shift_jobs(namespace, id)
);
CREATE TABLE IF NOT EXISTS shift_slots (
  namespace TEXT NOT NULL, scope TEXT NOT NULL, key TEXT NOT NULL,
  job TEXT NOT NULL, record TEXT NOT NULL,
  PRIMARY KEY(namespace, scope, key),
  FOREIGN KEY(namespace, job) REFERENCES shift_jobs(namespace, id)
);
CREATE TABLE IF NOT EXISTS shift_scheduler (
  namespace TEXT PRIMARY KEY, record TEXT NOT NULL,
  FOREIGN KEY(namespace) REFERENCES shift_namespaces(namespace)
);
CREATE TABLE IF NOT EXISTS shift_control (
  namespace TEXT PRIMARY KEY, record TEXT NOT NULL,
  FOREIGN KEY(namespace) REFERENCES shift_namespaces(namespace)
);
`;

/** The schema as single statements, because a driver executes one statement per call. */
export const SCHEMA_STATEMENTS = SCHEMA_SQL.split(";\n").flatMap(
  (statement) => {
    const trimmed = statement.trim();

    if (trimmed.length === 0) {
      return [];
    }

    return [trimmed];
  },
);

/** The tables and indexes the schema creates; an open that finds them all has nothing to create. */
export const SCHEMA_OBJECTS = SCHEMA_STATEMENTS.flatMap((statement) => {
  const created =
    /^CREATE (?:UNIQUE )?(?:TABLE|INDEX) IF NOT EXISTS (\w+)/.exec(statement);

  if (created?.[1] === undefined) {
    return [];
  }

  return [created[1]];
});
