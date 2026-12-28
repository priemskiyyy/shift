import { z } from "zod";

export const journalEvent = z.object({
  at: z.string(),
  launch: z.string(),
  name: z.string(),
  data: z.looseObject({ job: z.string().optional() }),
});

export type JournalEvent = z.infer<typeof journalEvent>;
