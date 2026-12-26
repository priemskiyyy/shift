import type { CrewSessionValue, TimelineEntry } from "example-shared";
import type { Answer } from "src/state/Answer";

export type ApplicationAction =
  | { type: "SESSION_RESTORED"; crew: CrewSessionValue | null }
  | { type: "CREW_SELECTED"; crew: CrewSessionValue }
  | {
      type: "ANSWER_RECORDED";
      subject: "report" | "photo";
      answer: Answer;
      saved: string;
    }
  | { type: "RESTART_STARTED" }
  | { type: "RESTART_FINISHED"; entry: TimelineEntry }
  | { type: "CLOCK_SKIPPED"; entry: TimelineEntry }
  | { type: "FAILED"; message: string }
  | { type: "FAILURE_DISMISSED" };
