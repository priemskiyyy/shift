import type { JobView } from "@priemskiyyy/shift";
import { CREW_NAMES } from "../constants/CREW_NAMES";
import { crewSchema } from "../schemas/crewSchema";

/** The crew a job belongs to, by name, or `null` when it has no crew owner. */
export const describeOwner = (owner: JobView["owner"]) => {
  const crew = crewSchema.safeParse(owner?.key[1]);

  if (!crew.success) {
    return null;
  }

  return CREW_NAMES[crew.data];
};
