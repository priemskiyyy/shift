import type { RunReport } from "src/types/RunReport";

export const createRunReport = (): RunReport => ({
  started: 0,
  succeeded: 0,
  failed: 0,
  yielded: 0,
  deferred: 0,
  interrupted: 0,
  quarantined: 0,
  stale: 0,
  infrastructure: 0,
  remaining: null,
});
