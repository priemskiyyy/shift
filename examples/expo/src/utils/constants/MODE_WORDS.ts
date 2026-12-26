import type { DispatchMode } from "src/shift/DispatchMode";

/** What the header says about where this build keeps its jobs. */
export const MODE_WORDS: Record<DispatchMode, string> = {
  web: "Web preview: queue in memory, a reload starts over",
  device: "On device: SQLite and background tasks",
};
