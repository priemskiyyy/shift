import type { ApplicationState } from "src/state/ApplicationState";

export const initialApplicationState: ApplicationState = {
  crew: null,
  receipt: null,
  hint: null,
  photos: 0,
  failure: null,
  restarting: false,
  restarts: 0,
  events: [],
};
