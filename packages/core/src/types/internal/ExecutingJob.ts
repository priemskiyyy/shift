import type { RunningJob } from "src/types/internal/RunningJob";

export type ExecutingJob = RunningJob & { lifecycle: { phase: "executing" } };
