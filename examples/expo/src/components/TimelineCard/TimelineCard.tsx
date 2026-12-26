import type React from "react";
import { useMemo, useState } from "react";
import { Text, View } from "react-native";
import { ClockCounterClockwise } from "phosphor-react-native/src/icons/ClockCounterClockwise";
import { Play } from "phosphor-react-native/src/icons/Play";
import { devtools } from "@priemskiyyy/shift-devtools";
import { useObservable, useShift } from "@priemskiyyy/shift-react";
import { buildTimeline, formatClock, formatRunReport } from "example-shared";
import type { TimelineEntry } from "example-shared";
import { ActionButton } from "src/components/ActionButton/ActionButton";
import { Card } from "src/components/Card/Card";
import { EmptyState } from "src/components/EmptyState/EmptyState";
import { ToneDot } from "src/components/ToneDot/ToneDot";

type TimelineCardProps = {
  events: TimelineEntry[];
  onFailure: (message: string) => void;
};

export const TimelineCard: React.FunctionComponent<TimelineCardProps> = ({
  events,
  onFailure,
}) => {
  const jobs = useShift();
  // The inspector attaches while this card is mounted and detaches when it unmounts.
  const inspector = useMemo(() => devtools(jobs), [jobs]);
  const entries = buildTimeline(useObservable(inspector), events);
  const [result, setResult] = useState<string | null>(null);

  const handleRunPress = () => {
    jobs
      .run()
      .then((report) => setResult(formatRunReport(report)))
      .catch((failure: Error) => onFailure(failure.message));
  };

  return (
    <Card
      title="Timeline"
      description="When jobs were queued and settled, what Shift noticed, and what the app did."
      icon={ClockCounterClockwise}
    >
      <View className="gap-1">
        <View className="flex-row">
          <ActionButton
            label="Run now"
            variant="primary"
            icon={Play}
            onPress={handleRunPress}
          />
        </View>
        <Text className="text-xs text-zinc-500 dark:text-zinc-400">
          Asks Shift to run any job that is ready, without waiting for its own
          timer.
        </Text>
      </View>
      {result === null ? null : (
        <Text
          accessibilityLiveRegion="polite"
          className="text-sm text-zinc-700 dark:text-zinc-300"
        >
          {result}
        </Text>
      )}
      {entries.length === 0 ? (
        <EmptyState message="Nothing has happened yet." />
      ) : (
        <View role="list" aria-label="Timeline" className="gap-2">
          {entries.map((entry) => (
            <View
              key={entry.id}
              role="listitem"
              className="flex-row items-center gap-3"
            >
              <ToneDot tone={entry.tone} />
              <Text className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                {formatClock(entry.at)}
              </Text>
              <View className="flex-1">
                <Text className="text-sm text-zinc-800 dark:text-zinc-200">
                  {entry.label}
                </Text>
              </View>
            </View>
          ))}
        </View>
      )}
    </Card>
  );
};
