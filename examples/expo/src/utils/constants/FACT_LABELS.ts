/** The readable name of each fact the SQLite engine reports; any other fact shows its own key. */
export const FACT_LABELS: Record<string, string> = {
  version: "SQLite version",
  source: "SQLite build",
  journal: "Journal",
  synchronous: "Synchronous",
};
