import { AppState } from "react-native";
import { ShiftError, task } from "@priemskiyyy/shift";
import { z } from "zod";
import { countEvents } from "src/journal/countEvents";
import { record } from "src/journal/record";
import { pause } from "src/utils/pause";

const SECOND = 1000;

/** The jobs every case uses. Each writes to the journal what it did, so the evidence does not depend on the queue. */
export const tasks = {
  note: task({
    input: z.object({ label: z.string() }),
    run: ({ label }, context) => {
      record("note", {
        job: context.job.id,
        label,
        appState: AppState.currentState,
      });
    },
  }),
  steps: task({
    input: z.object({ count: z.number().int() }),
    checkpoint: z.object({ completed: z.number().int() }),
    run: async ({ count }, context) => {
      let completed = context.checkpoint?.completed ?? 0;

      record("steps-started", { job: context.job.id, from: completed });

      while (completed < count) {
        await pause(SECOND);
        await context.assertCurrent();
        await context.saveCheckpoint({ completed: completed + 1 });

        completed += 1;
        record("step", { job: context.job.id, completed });

        if (completed < count && context.shouldYield()) {
          return context.yield();
        }
      }
    },
  }),
  // Never looks at its signal the first time, the way a careless handler behaves.
  stubborn: task({
    input: z.object({ seconds: z.number().int() }),
    checkpoint: z.object({ late: z.boolean() }),
    run: async ({ seconds }, context) => {
      const job = context.job.id;
      const earlier = countEvents("stubborn-started", job);

      record("stubborn-started", { job, earlier });

      if (earlier > 0) {
        return;
      }

      for (let second = 1; second <= seconds; second += 1) {
        await pause(SECOND);
        record("stubborn-tick", {
          job,
          second,
          aborted: context.signal.aborted,
        });
      }

      try {
        await context.saveCheckpoint({ late: true });
        record("stubborn-saved", { job });
      } catch (error) {
        record("stubborn-refused", {
          job,
          code: error instanceof ShiftError ? error.code : `${error}`,
        });

        throw error;
      }
    },
  }),
};
