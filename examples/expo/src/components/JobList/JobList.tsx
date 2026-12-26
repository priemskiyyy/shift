import type React from "react";
import { useState } from "react";
import { Text, View } from "react-native";
import { useJobs, useShift } from "@priemskiyyy/shift-react";
import type { JobBlocker, JobView } from "@priemskiyyy/shift";
import { describeBlocker } from "example-shared";
import { P, match } from "ts-pattern";
import { EmptyState } from "src/components/EmptyState/EmptyState";
import { JobRow } from "src/components/JobRow/JobRow";

const VISIBLE_JOBS = 6;

type JobListProps = {
  onFailure: (message: string) => void;
};

// An explanation describes the job as it was when asked, so it is only shown for that revision.
type Explanation = { revision: number; lines: string[] };

// The background switch has its own card, and foreground runs never wait for it.
const describeForeground = (blocker: JobBlocker) => {
  if (blocker.kind === "scheduler") {
    return [];
  }

  return [describeBlocker(blocker)];
};

export const JobList: React.FunctionComponent<JobListProps> = ({
  onFailure,
}) => {
  const jobs = useShift();
  const page = useJobs(jobs.query({ limit: 50 }));

  const [explanations, setExplanations] = useState<Record<string, Explanation>>(
    {},
  );

  const handleExplainPress = (job: Pick<JobView, "id" | "revision">) => {
    jobs
      .job(job.id)
      .explain()
      .then((explanation) => {
        const lines = match(explanation)
          .with({ status: "missing" }, () => ["This job no longer exists."])
          .with({ status: "ready" }, ({ blockers }) => {
            const described = blockers.flatMap(describeForeground);

            if (described.length === 0) {
              return ["Nothing is blocking this job."];
            }

            return described;
          })
          .exhaustive();

        setExplanations((current) => ({
          ...current,
          [job.id]: { revision: job.revision, lines },
        }));
      })
      .catch((failure: Error) => onFailure(failure.message));
  };

  const handleCancelPress = (id: string) => {
    jobs
      .job(id)
      .cancel()
      .catch((failure: Error) => onFailure(failure.message));
  };

  const readBlockers = (job: Pick<JobView, "id" | "revision">) => {
    const explanation = explanations[job.id];

    if (explanation === undefined || explanation.revision !== job.revision) {
      return [];
    }

    return explanation.lines;
  };

  return match(page)
    .with({ status: "ready" }, ({ value }) => {
      if (value.items.length === 0) {
        return (
          <EmptyState message="No jobs yet. Submit a report to see how Shift runs it." />
        );
      }

      const more = value.next === null ? "" : "+";

      return (
        <View className="gap-3">
          <View role="list" aria-label="Jobs" className="gap-3">
            {value.items.slice(0, VISIBLE_JOBS).map((job) => (
              <JobRow
                key={job.id}
                job={job}
                blockers={readBlockers(job)}
                onExplainPress={() => handleExplainPress(job)}
                onCancelPress={() => handleCancelPress(job.id)}
              />
            ))}
          </View>
          {value.items.length > VISIBLE_JOBS ? (
            <Text className="text-xs text-zinc-500 dark:text-zinc-400">
              {`Showing ${VISIBLE_JOBS} of ${value.items.length}${more} jobs, newest first.`}
            </Text>
          ) : null}
        </View>
      );
    })
    .with({ status: "error" }, ({ error }) => (
      <Text className="text-sm text-rose-700 dark:text-rose-300">
        {error.message}
      </Text>
    ))
    .with(
      P.union(null, {
        status: P.union("uninitialized", "loading", "missing", "disposed"),
      }),
      () => <EmptyState message="Loading jobs from storage..." />,
    )
    .exhaustive();
};
