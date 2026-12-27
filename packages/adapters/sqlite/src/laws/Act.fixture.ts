/** What a handler does when it is called. A job has a list of them, one for each execution, and succeeds after the last. */
export type Step =
  | "succeed"
  | "fail"
  | "fail-for-good"
  | "fail-until-later"
  | "yield"
  | "save-and-yield"
  | "defer";

export type Person = "ada" | "bob";

export type Order = {
  steps: Step[];
  person: Person | null;
  priority: 0 | 5;
  /** Milliseconds from now. */
  delay: number;
  /** Milliseconds from now until the last moment at which it may start. */
  expires: number | null;
  request: "one" | "two" | null;
  dedupe: "join-pending" | "join-active" | null;
};

/** One thing that happens to an application, to its storage or to the clock of its phone. */
export type Act =
  | { act: "enqueue"; order: Order }
  /** The commit happened and its answer did not come, nor could the receipt be read. */
  | { act: "enqueue-unheard"; order: Order }
  /** The disk is full: nothing is written. */
  | { act: "enqueue-refused"; order: Order }
  | { act: "run" }
  | { act: "run-in-background" }
  | { act: "pass"; milliseconds: number }
  /** The clock of the phone is set, and no time passes. */
  | { act: "jump"; milliseconds: number }
  | { act: "cancel"; job: number }
  | { act: "activate" | "pause" | "resume" | "revoke"; person: Person }
  | { act: "restart" }
  /** An update of the application, whose tasks ask for another number of retries. */
  | { act: "update"; maxRetries: number }
  /** Another process takes the job, calls its handler and dies, after a checkpoint or before. */
  | { act: "die"; job: number; saves: boolean }
  /** That process was only asleep, and wants to save that the job is done. */
  | { act: "wake" }
  /** It was only asleep, hears that it is in the background, and gives the job back. */
  | { act: "give-back" };
