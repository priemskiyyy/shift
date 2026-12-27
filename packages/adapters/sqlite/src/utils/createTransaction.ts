import type { QueueTransaction, StoredJob } from "@priemskiyyy/shift/adapter";
import {
  jobSchema,
  ownerSchema,
  receiptSchema,
  slotSchema,
  namespaceSchema,
  intentSchema,
  controlLeaseSchema,
  ShiftError,
} from "@priemskiyyy/shift/adapter";

import type { SqliteDatabase } from "src/types/SqliteDatabase";
import type { SqliteValue } from "src/types/SqliteValue";
import { getJobSelect } from "src/utils/getJobSelect";
import { readNumberColumn } from "src/utils/readNumberColumn";
import { readTextColumn } from "src/utils/readTextColumn";

export const createTransaction = (
  connection: SqliteDatabase,
  namespace: string,
): QueueTransaction => {
  const read = async <Value>(
    sql: string,
    parameters: SqliteValue[],
    parse: (value: object) => Value,
  ): Promise<Value | null> => {
    const row = await connection.getFirstAsync(sql, parameters);

    if (row === null) {
      return null;
    }

    return parse(JSON.parse(readTextColumn(row, "record")));
  };

  return {
    namespace: {
      read: async () => {
        const row = await connection.getFirstAsync(
          "SELECT record FROM shift_namespaces WHERE namespace = ?",
          [namespace],
        );

        if (row === null) {
          return null;
        }

        try {
          return namespaceSchema.parse(
            JSON.parse(readTextColumn(row, "record")),
          );
        } catch (error) {
          throw new ShiftError({
            code: "PROTOCOL",
            message: "The stored namespace record is damaged.",
            cause: error instanceof Error ? error : undefined,
          });
        }
      },
      write: async (value) => {
        await connection.runAsync(
          "INSERT INTO shift_namespaces(namespace,record) VALUES(?,?) ON CONFLICT(namespace) DO UPDATE SET record=excluded.record",
          [namespace, JSON.stringify(value)],
        );
      },
    },
    jobs: {
      read: (id) =>
        read(
          "SELECT record FROM shift_jobs WHERE namespace = ? AND id = ?",
          [namespace, id],
          jobSchema.parse,
        ),
      write: async (job) => {
        const lease =
          job.lifecycle.state === "running" ? job.lifecycle.lease : null;

        await connection.runAsync(
          `INSERT INTO shift_jobs(namespace,id,sequence,task,version,state,eligible,priority,owner_key,owner_generation,lease_expires,lease_runner,execution,fence,payload,settled,record)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
          ON CONFLICT(namespace,id) DO UPDATE SET version=excluded.version,state=excluded.state,eligible=excluded.eligible,priority=excluded.priority,owner_key=excluded.owner_key,owner_generation=excluded.owner_generation,lease_expires=excluded.lease_expires,lease_runner=excluded.lease_runner,execution=excluded.execution,fence=excluded.fence,payload=excluded.payload,settled=excluded.settled,record=excluded.record`,
          [
            namespace,
            job.id,
            job.sequence,
            job.task.id,
            job.task.version,
            job.lifecycle.state,
            job.timestamps.eligible,
            job.policy.priority,
            job.owner?.key ?? null,
            job.owner?.generation ?? null,
            lease?.expires ?? null,
            lease?.runner.id ?? null,
            lease?.execution.id ?? null,
            job.claim.fence,
            job.payload.status,
            job.timestamps.settled,
            JSON.stringify(job),
          ],
        );
      },
      query: async (query) => {
        if (query.states?.length === 0) {
          return [];
        }

        const jobs: StoredJob[] = [];
        let after = query.after;

        // A damaged row is skipped, so keep reading until the page is full or the rows end.
        // A short page must always mean the last page.
        while (jobs.length < query.limit) {
          const limit = query.limit - jobs.length;
          const select = getJobSelect(namespace, query, after, limit);

          const rows = await connection.getAllAsync(
            select.sql,
            select.parameters,
          );

          for (const row of rows) {
            try {
              jobs.push(
                jobSchema.parse(JSON.parse(readTextColumn(row, "record"))),
              );
            } catch {
              // Preserve unsupported or damaged rows so recovery and queries still serve healthy work.
            }
          }

          const last = rows.at(-1);

          if (last === undefined || rows.length < limit) {
            return jobs;
          }

          after = readNumberColumn(last, "sequence");
        }

        return jobs;
      },
      candidates: async (query) => {
        // One ordered index walk per state. `state IN (...)` with ORDER BY forces
        // SQLite to sort every runnable row, which is O(pending) per page.
        const where = [
          "namespace = ?",
          "state = ?",
          "eligible <= ?",
          "NOT EXISTS (SELECT 1 FROM shift_owners WHERE shift_owners.namespace = shift_jobs.namespace AND shift_owners.owner_key = shift_jobs.owner_key AND shift_owners.generation = shift_jobs.owner_generation AND shift_owners.state = 'paused')",
        ];

        const keyset: SqliteValue[] = [];

        if (query.after !== null) {
          if (query.order === "oldest") {
            where.push("sequence > ?");
            keyset.push(query.after.sequence);
          } else {
            // The leading range lets the index seek; the disjunction refines within the priority.
            where.push(
              "priority <= ?",
              "(priority < ? OR (priority = ? AND eligible > ?) OR (priority = ? AND eligible = ? AND sequence > ?))",
            );
            keyset.push(
              query.after.priority,
              query.after.priority,
              query.after.priority,
              query.after.eligible,
              query.after.priority,
              query.after.eligible,
              query.after.sequence,
            );
          }
        }

        const order =
          query.order === "oldest"
            ? "sequence"
            : "priority DESC, eligible, sequence";

        const branch = `SELECT record, sequence, priority, eligible FROM shift_jobs WHERE ${where.join(" AND ")} ORDER BY ${order} LIMIT ?`;

        const parameters: SqliteValue[] = ["queued", "blocked"].flatMap(
          (state) => [namespace, state, query.at, ...keyset, query.limit],
        );

        parameters.push(query.limit);

        const rows = await connection.getAllAsync(
          `SELECT record, sequence, priority, eligible FROM (${branch}) UNION ALL SELECT record, sequence, priority, eligible FROM (${branch}) ORDER BY ${order} LIMIT ?`,
          parameters,
        );

        const jobs: StoredJob[] = [];
        let unreadable = 0;

        for (const row of rows) {
          try {
            jobs.push(
              jobSchema.parse(JSON.parse(readTextColumn(row, "record"))),
            );
          } catch {
            // Preserve unsupported or damaged rows. Advance from SQL projections
            // so a bad row cannot hide healthy work later in the index.
            unreadable += 1;
          }
        }

        const last = rows.at(-1);

        const next =
          last === undefined || rows.length < query.limit
            ? null
            : {
                sequence: readNumberColumn(last, "sequence"),
                priority: readNumberColumn(last, "priority"),
                eligible: readNumberColumn(last, "eligible"),
              };

        return { jobs, next, unreadable, order: query.order };
      },
      countLeases: async (at) => {
        const result = await connection.getFirstAsync(
          "SELECT count(*) AS count FROM shift_jobs WHERE namespace = ? AND state = 'running' AND lease_expires > ?",
          [namespace, at],
        );

        if (result === null) {
          return 0;
        }

        return readNumberColumn(result, "count");
      },
      countPending: async () => {
        const result = await connection.getFirstAsync(
          "SELECT count(*) AS count FROM shift_jobs WHERE namespace = ? AND state IN ('queued','blocked','running','quarantined')",
          [namespace],
        );

        if (result === null) {
          return 0;
        }

        return readNumberColumn(result, "count");
      },
    },
    owners: {
      read: (owner) =>
        read(
          "SELECT record FROM shift_owners WHERE namespace = ? AND owner_key = ? AND generation = ?",
          [namespace, owner.key, owner.generation],
          ownerSchema.parse,
        ),
      current: (key) =>
        read(
          "SELECT record FROM shift_owners WHERE namespace = ? AND owner_key = ? AND state IN ('active','paused')",
          [namespace, key],
          ownerSchema.parse,
        ),
      write: async (owner) => {
        await connection.runAsync(
          "INSERT INTO shift_owners(namespace,owner_key,generation,state,record) VALUES(?,?,?,?,?) ON CONFLICT(namespace,owner_key,generation) DO UPDATE SET state=excluded.state,record=excluded.record",
          [
            namespace,
            owner.descriptor.key,
            owner.descriptor.generation,
            owner.state,
            JSON.stringify(owner),
          ],
        );
      },
    },
    receipts: {
      read: (scope, request) =>
        read(
          "SELECT record FROM shift_receipts WHERE namespace = ? AND scope = ? AND request = ?",
          [namespace, scope, request],
          receiptSchema.parse,
        ),
      write: async (receipt) => {
        await connection.runAsync(
          "INSERT INTO shift_receipts(namespace,scope,request,job,record) VALUES(?,?,?,?,?)",
          [
            namespace,
            receipt.scope,
            receipt.request.id,
            receipt.job.id,
            JSON.stringify(receipt),
          ],
        );
      },
    },
    slots: {
      read: (scope, key) =>
        read(
          "SELECT record FROM shift_slots WHERE namespace = ? AND scope = ? AND key = ?",
          [namespace, scope, key],
          slotSchema.parse,
        ),
      write: async (slot) => {
        await connection.runAsync(
          "INSERT INTO shift_slots(namespace,scope,key,job,record) VALUES(?,?,?,?,?) ON CONFLICT(namespace,scope,key) DO UPDATE SET job=excluded.job,record=excluded.record",
          [namespace, slot.scope, slot.key, slot.job.id, JSON.stringify(slot)],
        );
      },
      remove: async (scope, key) => {
        await connection.runAsync(
          "DELETE FROM shift_slots WHERE namespace = ? AND scope = ? AND key = ?",
          [namespace, scope, key],
        );
      },
    },
    scheduler: {
      read: async () => {
        const value = await read(
          "SELECT record FROM shift_scheduler WHERE namespace = ?",
          [namespace],
          intentSchema.parse,
        );

        if (value === null) {
          return {
            enabled: false,
            adapter: "none",
            revision: 0,
            signature: "",
          };
        }

        return value;
      },
      write: async (intent) => {
        await connection.runAsync(
          "INSERT INTO shift_scheduler(namespace,record) VALUES(?,?) ON CONFLICT(namespace) DO UPDATE SET record=excluded.record",
          [namespace, JSON.stringify(intent)],
        );
      },
    },
    control: {
      read: () =>
        read(
          "SELECT record FROM shift_control WHERE namespace = ?",
          [namespace],
          controlLeaseSchema.parse,
        ),
      write: async (lease) => {
        await connection.runAsync(
          "INSERT INTO shift_control(namespace,record) VALUES(?,?) ON CONFLICT(namespace) DO UPDATE SET record=excluded.record",
          [namespace, JSON.stringify(lease)],
        );
      },
    },
  };
};
