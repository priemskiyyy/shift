import { Shift, task } from "@priemskiyyy/shift";
import { createMockRuntime, createMockQueue } from "@priemskiyyy/shift/mock";

export const createShift = () => {
  const runtime = createMockRuntime();
  let calls = 0;

  const jobs = new Shift({
    namespace: "react",
    runtime,
    queue: createMockQueue(),
    tasks: {
      work: task({
        run: () => {
          calls += 1;
        },
      }),
    },
  });

  return { jobs, runtime, calls: () => calls };
};
