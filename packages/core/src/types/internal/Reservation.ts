import type { StoredJob } from "src/types/StoredJob";

/** One claimed slot in a namespace: `physical` while application code still runs, `complete` once its turn is over. */
export type Reservation = {
  job: StoredJob;
  physical: boolean;
  complete: boolean;
  release: () => void;
};
