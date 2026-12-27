import { expect, test } from "vitest";

import { accepted } from "src/mock/accepted";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { createShift } from "src/utils/Shift.fixture";
import { task } from "src/utils/task";

test("an enqueue does not join a job whose start deadline has passed", async () => {
  const runtime = createMockRuntime();

  for (const mode of ["join-pending", "join-active"] satisfies Array<
    "join-pending" | "join-active"
  >) {
    let ran = 0;

    const jobs = createShift({
      namespace: `join-expired-${mode}`,
      runtime,
      limits: { capacity: 1 },
      tasks: {
        work: task({
          run: () => {
            ran += 1;
          },
        }),
      },
    });

    const dedupe = { key: ["photos"], mode };

    const old = accepted(
      await jobs.task("work").enqueue({
        dedupe,
        timing: { expires: { at: runtime.now() + 1000 } },
      }),
    );

    await runtime.advance(999);
    expect(accepted(await jobs.task("work").enqueue({ dedupe })).id).toBe(
      old.id,
    );
    await runtime.advance(1);

    const next = accepted(await jobs.task("work").enqueue({ dedupe }));

    expect(next.id).not.toBe(old.id);
    expect(await old.read()).toMatchObject({ value: { state: "expired" } });
    await jobs.run();
    expect(ran).toBe(1);
    expect(await next.read()).toMatchObject({ value: { state: "succeeded" } });
    await jobs.dispose();
  }
});

test("an enqueue still joins a job that started before its deadline and runs past it", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "join-running-past-deadline",
    runtime,
    tasks: {
      work: task({
        run: () =>
          new Promise<void>((resolve) => {
            runtime.setTimer(resolve, 5000);
          }),
      }),
    },
  });

  const dedupe = { key: ["photos"], mode: "join-active" } satisfies {
    key: string[];
    mode: "join-active";
  };

  const first = accepted(
    await jobs.task("work").enqueue({
      dedupe,
      timing: { expires: { at: runtime.now() + 1000 } },
    }),
  );

  const run = jobs.run();

  await runtime.advance(2000);
  expect(accepted(await jobs.task("work").enqueue({ dedupe })).id).toBe(
    first.id,
  );
  await runtime.advance(5000);
  await run;
  expect(await first.read()).toMatchObject({ value: { state: "succeeded" } });
  await jobs.dispose();
});
