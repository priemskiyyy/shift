import { z } from "zod";

import { task } from "src/utils/task";

declare const flag: boolean;

// @ts-expect-error a boolean known only at runtime cannot decide the handler's owner type.
task({ version: 1, owned: flag, run: () => {} });

export const explicitlyUnowned = task({
  version: 1,
  owned: false,
  run: (_input, context) => {
    // @ts-expect-error owned: false is the same as omitting it.
    context.owner.generation.toUpperCase();
  },
});

export const literalOutput = task({
  version: 1,
  output: z.object({ status: z.literal("yielded") }),
  run: () => ({ status: "yielded" }),
});

export const asynchronousLiteralOutput = task({
  version: 1,
  output: z.object({ status: z.literal("complete") }),
  run: async () => ({ status: "complete" }),
});

// @ts-expect-error returning a different literal violates the output contract.
task({ version: 1, output: z.literal("complete"), run: () => "pending" });

export const transformed = task({
  version: 1,
  input: z.string().transform((value) => new Date(value)),
  output: z.string().transform((value) => value.length),
  checkpoint: z.string().transform((value) => Number.parseInt(value, 10)),
  owned: true,
  run: async (input, context) => {
    input.getTime();
    context.owner.generation.toUpperCase();
    context.checkpoint?.toFixed();
    await context.saveCheckpoint("2");

    // @ts-expect-error checkpoint input is a string, even though output is a number.
    await context.saveCheckpoint(2);

    return "done";
  },
});

export const noInput = task({
  version: 1,
  run: async (input, context) => {
    // @ts-expect-error an unowned task has no owner.
    context.owner.generation.toUpperCase();

    const absent: undefined = input;

    // @ts-expect-error undeclared checkpoint methods are absent.
    context.saveCheckpoint("cursor");

    return absent;
  },
});

// @ts-expect-error no-output handlers cannot return an arbitrary value.
task({ version: 1, run: () => 42 });

task({
  version: 1,
  output: z.string().transform((value) => Number.parseInt(value, 10)),
  // @ts-expect-error the declared output requires raw string input.
  run: () => 42,
});
