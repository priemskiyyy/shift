import type { JobQuery } from "@priemskiyyy/shift/adapter";

import type { SqliteValue } from "src/types/SqliteValue";
import { STATE_BRANCH_LIMIT } from "src/utils/constants/queries";

/** One page of a job query, starting after a sequence so a caller can continue past unreadable rows; a few states merge one ordered index range each, because `state IN (...)` walks the namespace when fewer than a page match. */
export const getJobSelect = (
  namespace: string,
  query: JobQuery,
  after: number | undefined,
  limit: number,
) => {
  const where = ["namespace = ?"];
  const parameters: SqliteValue[] = [namespace];

  if (after !== undefined) {
    where.push(query.order === "oldest" ? "sequence > ?" : "sequence < ?");
    parameters.push(after);
  }

  // A literal, because a partial index serves only a query that states its condition.
  if (query.payload === "retained") {
    where.push("payload = 'retained'");
  }

  if (query.payload === "pruned") {
    where.push("payload = 'pruned'");
  }

  if (query.settled !== undefined) {
    where.push("settled <= ?");
    parameters.push(query.settled.before);
  }

  if (query.task !== undefined) {
    where.push("task = ?");
    parameters.push(query.task);
  }

  if (query.owner !== undefined) {
    where.push("owner_key = ?", "owner_generation = ?");
    parameters.push(query.owner.key, query.owner.generation);
  }

  const direction = query.order === "oldest" ? "ASC" : "DESC";
  const order = `ORDER BY sequence ${direction} LIMIT ?`;
  const states = query.states ?? [];

  // Pruning filters on settlement and payload, which have their own index, so they keep one range.
  const merged =
    states.length > 1 &&
    states.length <= STATE_BRANCH_LIMIT &&
    query.payload === undefined &&
    query.settled === undefined;

  if (merged) {
    const branch = `SELECT record, sequence FROM shift_jobs WHERE ${[...where, "state = ?"].join(" AND ")} ${order}`;

    return {
      sql: `${states.map(() => `SELECT record, sequence FROM (${branch})`).join(" UNION ALL ")} ${order}`,
      parameters: [
        ...states.flatMap((state) => [...parameters, state, limit]),
        limit,
      ],
    };
  }

  if (query.states !== undefined) {
    where.push(`state IN (${query.states.map(() => "?").join(",")})`);
    parameters.push(...query.states);
  }

  parameters.push(limit);

  return {
    sql: `SELECT record, sequence FROM shift_jobs WHERE ${where.join(" AND ")} ${order}`,
    parameters,
  };
};
