import { journalEvent, type JournalEvent } from "src/journal/JournalEvent";
import { journal } from "src/journal/journal";

/** Every event any launch wrote, oldest first. */
export const readEvents = (): JournalEvent[] =>
  journal
    .textSync()
    .split("\n")
    .flatMap((line) => {
      if (line === "") {
        return [];
      }

      return [journalEvent.parse(JSON.parse(line))];
    });
