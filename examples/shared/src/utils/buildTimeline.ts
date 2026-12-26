import type {
  DevtoolsJob,
  DevtoolsSnapshot,
} from "@priemskiyyy/shift-devtools";
import { describeDiagnostic } from "../formatting/describeDiagnostic";
import { describeFailure } from "../formatting/describeFailure";
import { formatJobState } from "../formatting/formatJobState";
import type { TimelineEntry } from "../types/TimelineEntry";
import { getJobTone } from "./getJobTone";

const TIMELINE_LIMIT = 30;

const describeSettlement = (job: DevtoolsJob) => {
  if (job.state === "failed") {
    return `${job.task.id} failed: ${describeFailure(job.counts)}`;
  }

  return `${job.task.id} ${formatJobState(job.state).toLowerCase()}`;
};

/**
 * Merges job lifecycle moments, diagnostics and what the app itself did (a restart, a clock
 * jump) into one list from a devtools snapshot, newest first.
 */
export const buildTimeline = (
  snapshot: DevtoolsSnapshot,
  events: TimelineEntry[] = [],
): TimelineEntry[] => {
  const entries: TimelineEntry[] = [
    ...events,
    ...snapshot.diagnostics.map((event): TimelineEntry => ({
      id: `diagnostic-${event.sequence}`,
      at: event.at,
      tone: "warning",
      label: `Shift noticed: ${describeDiagnostic(event.code)}`,
    })),
  ];

  if (snapshot.queue.status === "ready") {
    for (const job of snapshot.queue.value.items) {
      entries.push({
        id: `${job.id}-created`,
        at: job.timestamps.created,
        tone: "info",
        label: `${job.task.id} queued`,
      });

      if (job.timestamps.settled !== null) {
        entries.push({
          id: `${job.id}-settled`,
          at: job.timestamps.settled,
          tone: getJobTone(job.state),
          label: describeSettlement(job),
        });
      }
    }
  }

  return entries
    .sort((first, second) => second.at - first.at)
    .slice(0, TIMELINE_LIMIT);
};
