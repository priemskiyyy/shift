import type { SchedulerHost } from "@priemskiyyy/shift";

/** The live Shift host behind one native task, and the signature it registered with. */
export type OwnedHost = {
  host: SchedulerHost | null;
  signature: string;
};
