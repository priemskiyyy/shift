import { expect, test } from "vitest";

import { accepted } from "src/mock/accepted";
import { createMockQueue } from "src/mock/createMockQueue";
import { createMockRuntime } from "src/mock/createMockRuntime";
import { HANDLE_LIMIT } from "src/utils/constants/limits";
import { createShift } from "src/utils/Shift.fixture";
import { ShiftError } from "src/utils/ShiftError";
import { task } from "src/utils/task";

const tasks = { work: task({ run: () => {} }) };

test("wait() on a handle that made room for others ends when the Shift is disposed", async () => {
  const runtime = createMockRuntime();

  const jobs = createShift({
    namespace: "wait-after-eviction",
    runtime,
    tasks,
  });

  const job = accepted(await jobs.task("work").enqueue());

  for (let index = 0; index <= HANDLE_LIMIT; index += 1) {
    jobs.task("work").job(`other-${index}`);
  }

  let said = "nothing";

  job.wait().catch((error: ShiftError) => {
    said = error.code;
  });

  await job.read();
  await jobs.dispose();
  await runtime.flush();
  expect(said).toBe("DISPOSED");
  expect(job.get().status).toBe("disposed");
});

test("wait() does not answer with an error from before it was called", async () => {
  const queue = createMockQueue();
  const runtime = createMockRuntime();
  let broken = false;

  const jobs = createShift({
    namespace: "wait-after-error",
    runtime,
    queue: {
      ...queue,
      open: async (request) => {
        const session = await queue.open(request);
        const { readJob } = session;

        session.readJob = async (...arguments_) => {
          if (broken) {
            throw new ShiftError({ code: "QUEUE_IO", message: "Busy." });
          }

          return readJob(...arguments_);
        };

        return session;
      },
    },
    tasks,
  });

  const job = accepted(await jobs.task("work").enqueue());

  broken = true;
  expect(await job.read()).toMatchObject({ status: "error" });
  broken = false;

  const waiting = job.wait();

  await jobs.run();
  expect(await waiting).toMatchObject({ value: { state: "succeeded" } });

  broken = true;
  expect(await job.read()).toMatchObject({ status: "error" });
  expect(await job.wait()).toMatchObject({ status: "error" });
  await jobs.dispose();
});
