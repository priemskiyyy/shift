import { z } from "zod";

import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { Shift } from "src/utils/Shift";
import { task } from "src/utils/task";

// Which schemas a task may declare as its input, and what enqueue then takes.
type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

const json: z.ZodType<Json, Json> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(json),
    z.record(z.string(), json),
  ]),
);

const jobs = new Shift({
  namespace: "input-types",
  runtime: createMockRuntime(),
  queue: createMockQueue(),
  tasks: {
    optional: task({ input: z.string().optional(), run: () => {} }),
    nothing: task({ input: z.undefined(), run: () => {} }),
    union: task({ input: z.union([z.string(), z.number()]), run: () => {} }),
    variant: task({
      input: z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("a"), a: z.string() }),
        z.object({ kind: z.literal("b"), b: z.number() }),
      ]),
      run: () => {},
    }),
    tuple: task({ input: z.tuple([z.string(), z.number()]), run: () => {} }),
    recursive: task({ input: json, run: () => {} }),
  },
});

// An optional input is still a position: undefined is a value, an omission is not.
jobs.task("optional").enqueue(undefined);
jobs.task("optional").enqueue("text");
// @ts-expect-error the input position is required even when its value may be undefined.
jobs.task("optional").enqueue();
jobs.task("nothing").enqueue(undefined);
// @ts-expect-error z.undefined() declares an input, so it is still required.
jobs.task("nothing").enqueue();

// Unions, tuples and recursive JSON keep their members.
jobs.task("union").enqueue(1);
// @ts-expect-error a boolean is in neither member.
jobs.task("union").enqueue(true);
jobs.task("variant").enqueue({ kind: "a", a: "text" });
// @ts-expect-error the discriminant selects the member.
jobs.task("variant").enqueue({ kind: "a", b: 1 });
jobs.task("tuple").enqueue(["text", 1]);
// @ts-expect-error tuple positions are ordered.
jobs.task("tuple").enqueue([1, "text"]);
jobs.task("recursive").enqueue({ nested: [1, { deep: null }] });

// Anything JSON cannot hold is refused when the task is declared.
// @ts-expect-error void is not JSON.
task({ input: z.void(), run: () => {} });
// @ts-expect-error a bigint is not JSON.
task({ input: z.bigint(), run: () => {} });
// @ts-expect-error a Set is not JSON.
task({ input: z.set(z.string()), run: () => {} });
// @ts-expect-error a function is not JSON.
task({ input: z.function(), run: () => {} });
// @ts-expect-error a schema that accepts unknown values cannot promise JSON.
task({ input: z.unknown(), run: () => {} });
