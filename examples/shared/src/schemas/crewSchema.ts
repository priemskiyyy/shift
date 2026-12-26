import { z } from "zod";

export const crewSchema = z.enum(["ada", "grace"]);

export type Crew = z.output<typeof crewSchema>;
