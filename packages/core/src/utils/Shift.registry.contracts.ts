import { expectTypeOf } from "vitest";
import { z } from "zod";

import type { StandardSchema } from "src/types/StandardSchema";
import type { TaskDefinition } from "src/types/TaskDefinition";
import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { Shift } from "src/utils/Shift";
import { task } from "src/utils/task";

// A task declared inline in the registry literal must infer exactly what a
// standalone task() call infers. The registry's constraint is a contextual
// return type for task(), and without NoInfer on task()'s return type it
// supplies `TaskSchema | undefined` and `boolean` for every omitted parameter.
const pointSchema: StandardSchema<
  { x: number; y?: number },
  { x: number; y: number }
> = {
  "~standard": {
    version: 1,
    vendor: "contracts",
    validate: () => ({ value: { x: 0, y: 0 } }),
  },
};

const jobs = new Shift({
  namespace: "registry-types",
  runtime: createMockRuntime(),
  queue: createMockQueue(),
  tasks: {
    plain: task({ version: 1, run: () => {} }),
    throws: task({
      version: 1,
      input: z.string(),
      run: () => {
        throw new Error("always");
      },
    }),
    point: task({ version: 1, input: pointSchema, run: () => {} }),
    unowned: task({
      version: 1,
      run: (_input, context) => {
        // @ts-expect-error an inline unowned task has no owner either.
        context.owner.generation.toUpperCase();

        // @ts-expect-error an inline task without a checkpoint schema cannot save one.
        context.saveCheckpoint(1);
      },
    }),
    owned: task({ version: 1, owned: true, run: () => {} }),
  },
});

type Registry = typeof jobs extends Shift<infer TRegistry> ? TRegistry : never;

expectTypeOf<
  Registry["plain"]["schemas"]["input"]
>().toEqualTypeOf<undefined>();
expectTypeOf<
  Registry["plain"]["schemas"]["output"]
>().toEqualTypeOf<undefined>();
expectTypeOf<
  Registry["plain"]["schemas"]["checkpoint"]
>().toEqualTypeOf<undefined>();
expectTypeOf<Registry["plain"]["owned"]>().toEqualTypeOf<false>();
expectTypeOf<
  Registry["throws"]["schemas"]["output"]
>().toEqualTypeOf<undefined>();
expectTypeOf<Registry["point"]["schemas"]["input"]>().toEqualTypeOf<
  typeof pointSchema
>();
expectTypeOf<
  Registry["point"]["schemas"]["output"]
>().toEqualTypeOf<undefined>();
expectTypeOf<Registry["owned"]["owned"]>().toEqualTypeOf<true>();
expectTypeOf<Registry["unowned"]>().toEqualTypeOf<
  TaskDefinition<undefined, undefined, undefined, false>
>();

export const checkInlineViews = async () => {
  const observed = await jobs.task("plain").job("one").read();

  if (observed.status !== "ready" || observed.value.payload !== "available") {
    return;
  }

  // An inline task without schemas has no input, checkpoint or output.
  expectTypeOf(observed.value.input).toEqualTypeOf<undefined>();
  expectTypeOf(observed.value.checkpoint).toEqualTypeOf<undefined>();

  if (observed.value.state === "succeeded") {
    expectTypeOf(observed.value.output).toEqualTypeOf<undefined>();
  }
};
