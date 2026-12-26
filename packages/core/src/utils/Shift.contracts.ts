import { z } from "zod";

import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { Shift } from "src/utils/Shift";
import { task } from "src/utils/task";

const jobs = new Shift({
  namespace: "types",
  runtime: createMockRuntime(),
  queue: createMockQueue(),
  tasks: {
    transform: task({
      version: 1,
      input: z.string().transform((value) => Number.parseInt(value, 10)),
      output: z.string().transform((value) => Number.parseInt(value, 10)),
      run: (input) => input.toString(),
    }),
    plain: task({ version: 1, run: () => {} }),
    owned: task({
      version: 1,
      input: z.object({ account: z.string() }),
      owned: true,
      run: () => {},
    }),
  },
});

jobs.task("transform").enqueue("1");
jobs.task("plain").enqueue();
// @ts-expect-error a task handle cannot be rebound to another identity.
jobs.task("plain").id = "other";
// @ts-expect-error a job handle cannot be rebound to another identity.
jobs.task("plain").job("one").id = "other";
// @ts-expect-error an owner handle cannot be rebound to another generation.
jobs.owners.get({ key: ["account"], generation: "one" }).descriptor = {
  key: "account",
  generation: "two",
};
// @ts-expect-error enqueue accepts raw schema input, never transformed output.
jobs.task("transform").enqueue(1);
// @ts-expect-error tasks without input accept only submission options.
jobs.task("plain").enqueue("surprise");
// @ts-expect-error ownership cannot be omitted.
jobs.task("owned").enqueue({ account: "one" });
// @ts-expect-error registry keys are closed.
jobs.task("missing");
// @ts-expect-error consumers cannot choose an unchecked job result generic.
jobs.job<number>("invented");
// @ts-expect-error typed schema input must also be persistable raw JSON.
task({ version: 1, input: z.date(), run: () => {} });
jobs.task("plain").enqueue({
  // @ts-expect-error relative and absolute start times are mutually exclusive.
  timing: { delay: { seconds: 1 }, notBefore: 1000 },
});
// @ts-expect-error a mistyped unit is not a duration.
jobs.run({ budget: { secs: 10 } });
// @ts-expect-error explicit generics cannot invent an omitted input schema.
task<z.ZodString>({ version: 1, run: () => {} });

export const checkViews = async () => {
  const observed = await jobs.task("transform").job("one").read();

  if (observed.status !== "ready") {
    return;
  }

  const view = observed.value;

  if (view.payload === "pruned") {
    // @ts-expect-error a pruned payload has no input, and the type says so.
    view.input.toFixed();

    return;
  }

  if (view.payload !== "available") {
    return;
  }

  view.input.toFixed();

  if (view.state === "succeeded") {
    // Pruned and incompatible views are succeeded too, so the output may be absent.
    const output: number | null = view.output;

    JSON.stringify(output);
  }

  if (view.state === "queued") {
    // @ts-expect-error queued reasons are derived from the lifecycle contract.
    view.reason = "unrecognized";
  }

  if (view.state === "succeeded") {
    view.output.toFixed();

    return;
  }

  // @ts-expect-error non-success states never expose output.
  JSON.stringify(view.output);
};

export const checkEnqueue = async () => {
  const queued = await jobs.task("transform").enqueue("1");

  if (queued.status === "rejected") {
    queued.error.code.toUpperCase();

    return;
  }

  if (queued.status === "unknown") {
    queued.request.id.toUpperCase();

    return;
  }

  const observed = await queued.job.read();

  if (observed.status !== "ready" || observed.value.payload !== "available") {
    return;
  }

  observed.value.input.toFixed();

  if (observed.value.state === "succeeded") {
    observed.value.output.toFixed();

    // @ts-expect-error recovery retains the selected task's transformed output.
    observed.value.output.toUpperCase();
  }
};
