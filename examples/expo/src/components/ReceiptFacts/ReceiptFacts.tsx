import type React from "react";
import { Text, View } from "react-native";
import type { JobView } from "@priemskiyyy/shift";
import { describeEffect, formatClock } from "example-shared";
import { EffectBadge } from "src/components/EffectBadge/EffectBadge";
import { Fact } from "src/components/Fact/Fact";
import { JobStateBadge } from "src/components/JobStateBadge/JobStateBadge";

type ReceiptFactsProps = {
  job: Pick<JobView, "task" | "state" | "effect" | "counts" | "timestamps">;
};

export const ReceiptFacts: React.FunctionComponent<ReceiptFactsProps> = ({
  job,
}) => {
  const runs = job.counts.execution;

  return (
    <View
      role="status"
      accessibilityLiveRegion="polite"
      aria-label={`Receipt for the ${job.task.id}`}
      className="gap-3"
    >
      <Text className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
        {job.task.id}
      </Text>
      <Fact label="Accepted">
        <Text className="text-sm text-zinc-800 dark:text-zinc-200">
          {`Saved on this device at ${formatClock(job.timestamps.created)}`}
        </Text>
      </Fact>
      <Fact label="Executed">
        <View className="max-w-full flex-row flex-wrap items-center gap-2">
          <Text className="text-sm text-zinc-800 dark:text-zinc-200">
            {`Ran ${runs} ${runs === 1 ? "time" : "times"}, now`}
          </Text>
          <JobStateBadge state={job.state} />
        </View>
      </Fact>
      <Fact label="Confirmed">
        <View className="max-w-full flex-row flex-wrap items-center gap-2">
          <EffectBadge outcome={job.effect.outcome} />
          <Text className="text-sm text-zinc-800 dark:text-zinc-200">
            {describeEffect(job.effect.outcome)}
          </Text>
        </View>
      </Fact>
    </View>
  );
};
