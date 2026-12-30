import type { SchedulerHost, SchedulerObservation } from "@priemskiyyy/shift";

/** The live Shift host behind one native task, the signature it registered with, and how its wakes end. */
export type OwnedHost = {
  host: SchedulerHost | null;
  signature: string;
  expiration: SchedulerObservation["expiration"];
};
