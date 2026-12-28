import { readEvents } from "src/journal/readEvents";

/** How often an event was written for one job, by any launch. */
export const countEvents = (name: string, job: string) =>
  readEvents().filter((event) => event.name === name && event.data.job === job)
    .length;
