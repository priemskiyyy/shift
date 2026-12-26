import type React from "react";
import { Text, View } from "react-native";
import type { JobView } from "@priemskiyyy/shift";
import {
  describeJob,
  describeOwner,
  getProgressFraction,
  isJobActive,
} from "example-shared";
import { ActionButton } from "src/components/ActionButton/ActionButton";
import { Badge } from "src/components/Badge/Badge";
import { EffectBadge } from "src/components/EffectBadge/EffectBadge";
import { JobStateBadge } from "src/components/JobStateBadge/JobStateBadge";
import { ProgressBar } from "src/components/ProgressBar/ProgressBar";

type JobRowProps = {
  job: JobView;
  blockers: string[];
  onExplainPress: () => void;
  onCancelPress: () => void;
};

export const JobRow: React.FunctionComponent<JobRowProps> = ({
  job,
  blockers,
  onExplainPress,
  onCancelPress,
}) => {
  const fraction = getProgressFraction(job.progress);
  const owner = describeOwner(job.owner);

  return (
    <View
      role="listitem"
      className="gap-2 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800"
    >
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <View className="flex-row items-center gap-2">
          <Text className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
            {job.task.id}
          </Text>
          {owner === null ? null : <Badge tone="neutral">{owner}</Badge>}
        </View>
        <Text className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
          {job.id.slice(0, 8)}
        </Text>
      </View>
      <Text className="text-sm text-zinc-700 dark:text-zinc-300">
        {describeJob(job)}
      </Text>
      <View className="flex-row flex-wrap gap-2">
        <JobStateBadge state={job.state} />
        <EffectBadge outcome={job.effect.outcome} />
      </View>
      {fraction === null ? null : <ProgressBar fraction={fraction} />}
      {blockers.map((blocker) => (
        <Text
          key={blocker}
          className="text-xs text-amber-700 dark:text-amber-300"
        >
          {blocker}
        </Text>
      ))}
      {isJobActive(job.state) ? (
        <View className="flex-row gap-2">
          <ActionButton
            label="Explain"
            accessibilityLabel={`Explain ${job.task.id} ${job.id.slice(0, 8)}`}
            variant="neutral"
            onPress={onExplainPress}
          />
          <ActionButton
            label="Cancel"
            accessibilityLabel={`Cancel ${job.task.id} ${job.id.slice(0, 8)}`}
            variant="danger"
            onPress={onCancelPress}
          />
        </View>
      ) : null}
    </View>
  );
};
