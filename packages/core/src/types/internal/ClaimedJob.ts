import type { RunningJob } from "src/types/internal/RunningJob";

export type ClaimedJob = RunningJob & { lifecycle: { phase: "preparing" } };
