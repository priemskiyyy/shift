import { match } from "ts-pattern";
import type { ApplicationAction } from "src/state/ApplicationAction";
import type { ApplicationState } from "src/state/ApplicationState";

export const applicationReducer = (
  state: ApplicationState,
  action: ApplicationAction,
): ApplicationState =>
  match(action)
    .with({ type: "SESSION_RESTORED" }, ({ crew }) => ({
      ...state,
      crew,
    }))
    .with({ type: "CREW_SELECTED" }, ({ crew }) => {
      // Tapping the active crew again keeps its receipt and hint; a different crew starts clean.
      if (state.crew?.crew === crew.crew) {
        return { ...state, crew, failure: null };
      }

      return { ...state, crew, receipt: null, hint: null, failure: null };
    })
    .with({ type: "ANSWER_RECORDED" }, ({ subject, answer, saved }) =>
      match(answer)
        .with({ status: "accepted" }, ({ job }) => ({
          ...state,
          receipt: job.id,
          hint: saved,
          photos: subject === "photo" ? state.photos + 1 : state.photos,
        }))
        .with({ status: "rejected" }, ({ error }) => ({
          ...state,
          hint: `Not saved: ${error.code}.`,
        }))
        .with({ status: "unknown" }, () => ({
          ...state,
          hint: "Could not confirm the save. Check the job list, then retry.",
        }))
        .exhaustive(),
    )
    // The jobs are durable, so a restart keeps the receipt. The crew handle belonged
    // to the old Shift, so it waits for the session to be restored.
    .with({ type: "RESTART_STARTED" }, () => ({
      ...state,
      crew: null,
      hint: null,
      failure: null,
      restarting: true,
    }))
    .with({ type: "RESTART_FINISHED" }, ({ entry }) => ({
      ...state,
      restarting: false,
      restarts: state.restarts + 1,
      events: [...state.events, entry],
    }))
    .with({ type: "CLOCK_SKIPPED" }, ({ entry }) => ({
      ...state,
      events: [...state.events, entry],
    }))
    .with({ type: "FAILED" }, ({ message }) => ({
      ...state,
      failure: message,
      restarting: false,
    }))
    .with({ type: "FAILURE_DISMISSED" }, () => ({
      ...state,
      failure: null,
    }))
    .exhaustive();
