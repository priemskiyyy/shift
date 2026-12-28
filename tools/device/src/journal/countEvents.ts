import { readEvents } from "src/journal/readEvents";

export const countEvents = (name: string, job: string) =>
  readEvents().filter((event) => event.name === name && event.data.job === job)
    .length;
