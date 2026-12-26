import type { JobBlocker } from "@priemskiyyy/shift";
import { match } from "ts-pattern";

/** Says in plain words what is stopping a job right now. */
export const describeBlocker = (blocker: JobBlocker) =>
  match(blocker)
    .with({ kind: "task" }, () => "This build does not contain the task.")
    .with({ kind: "owner" }, ({ reason }) => `The crew session is ${reason}.`)
    .with({ kind: "installation" }, () => "The install is not verified yet.")
    .with({ kind: "lifecycle" }, ({ reason }) => `The job is ${reason}.`)
    .with({ kind: "timing" }, ({ reason }) => `The job is ${reason}.`)
    .with(
      { kind: "capacity" },
      ({ scope }) => `Waiting for a free ${scope} lane.`,
    )
    .with(
      { kind: "foreground" },
      () => "Waiting for the app to be in the foreground.",
    )
    .with(
      { kind: "network" },
      ({ required }) => `Waiting for the network to be ${required}.`,
    )
    .with({ kind: "scheduler" }, () => "Background delivery is not registered.")
    .exhaustive();
