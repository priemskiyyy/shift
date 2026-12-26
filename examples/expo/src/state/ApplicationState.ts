import type { CrewSessionValue, TimelineEntry } from "example-shared";

/** What the app itself remembers; jobs, storage and scheduling are read from Shift. */
export type ApplicationState = {
  crew: CrewSessionValue | null;
  receipt: string | null;
  /** What the last enqueue answered, until the crew changes. `null` means nothing to say yet. */
  hint: string | null;
  /** Photos saved so far, so each gets its own name. */
  photos: number;
  failure: string | null;
  restarting: boolean;
  restarts: number;
  /** What the app did that Shift cannot see: a restart, a clock jump. */
  events: TimelineEntry[];
};
