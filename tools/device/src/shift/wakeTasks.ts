import { AppState } from "react-native";
import { task } from "@priemskiyyy/shift";
import { z } from "zod";
import { record } from "src/journal/record";
import { tasks } from "src/shift/tasks";

/** What a wake may run: the shared jobs, and one that needs the network evidence only the wake queue has. */
export const wakeTasks = {
  ...tasks,
  gated: task({
    input: z.object({ label: z.string() }),
    constraints: { network: "online" },
    run: ({ label }, context) => {
      record("gated", {
        job: context.job.id,
        label,
        appState: AppState.currentState,
      });
    },
  }),
};
