import { isTerminal, jobSchema, ownerSchema } from "@priemskiyyy/shift/adapter";
import { expect, test } from "vitest";

import { SCHEMA_STATEMENTS } from "src/utils/constants/schema";

// A CHECK list is SQL, so no type can tie it to the protocol unions: this test does.
const readList = (table: string, expression: RegExp) => {
  const statement = SCHEMA_STATEMENTS.find((candidate) =>
    candidate.startsWith(`CREATE TABLE IF NOT EXISTS ${table} `),
  );

  const match = statement?.match(expression);

  return (match?.[1] ?? "").split(",").map((item) => item.replaceAll("'", ""));
};

const sorted = (items: string[]) => [...items].sort();

const states = jobSchema.shape.lifecycle.options.map(
  (variant) => variant.shape.state.value,
);

const payloads = jobSchema.shape.payload.options.map(
  (variant) => variant.shape.status.value,
);

test("the jobs table accepts exactly the lifecycle states and payload statuses of the protocol", () => {
  const stateList = readList("shift_jobs", /state IN \(([^)]+)\)\),/);
  const payloadList = readList("shift_jobs", /payload IN \(([^)]+)\)\)/);

  expect(sorted(stateList)).toEqual(sorted(states));
  expect(sorted(payloadList)).toEqual(sorted(payloads));
});

test("only a settled job may lose its payload, so the table allows pruning exactly for terminal states", () => {
  const prunable = readList(
    "shift_jobs",
    /payload <> 'pruned' OR state IN \(([^)]+)\)/,
  );

  expect(sorted(prunable)).toEqual(sorted(states.filter(isTerminal)));
});

test("the owners table accepts exactly the owner states of the protocol", () => {
  const ownerList = readList("shift_owners", /state IN \(([^)]+)\)/);

  expect(sorted(ownerList)).toEqual(sorted(ownerSchema.shape.state.options));
});
