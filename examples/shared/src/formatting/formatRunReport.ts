import type { RunReport } from "@priemskiyyy/shift";

/** Says in plain words what one foreground opportunity did. */
export const formatRunReport = (report: RunReport) => {
  if (report.started === 0) {
    return "Nothing was ready to run.";
  }

  const paused = report.yielded + report.deferred + report.interrupted;

  return `Started ${report.started}: ${report.succeeded} succeeded, ${report.failed} failed, ${paused} paused.`;
};
