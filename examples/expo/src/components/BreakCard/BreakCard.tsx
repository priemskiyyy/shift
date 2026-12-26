import type React from "react";
import { Text, View } from "react-native";
import { ArrowCounterClockwise } from "phosphor-react-native/src/icons/ArrowCounterClockwise";
import { FastForward } from "phosphor-react-native/src/icons/FastForward";
import { Flask } from "phosphor-react-native/src/icons/Flask";
import { Power } from "phosphor-react-native/src/icons/Power";
import { useObservable } from "@priemskiyyy/shift-react";
import { LAB_CONTROLS } from "example-shared";
import type { FieldApi, LabClock, TimelineEntry } from "example-shared";
import { ActionButton } from "src/components/ActionButton/ActionButton";
import { Card } from "src/components/Card/Card";
import { SwitchRow } from "src/components/SwitchRow/SwitchRow";

const SKIP_MILLISECONDS = 60_000;

type BreakCardProps = {
  api: FieldApi;
  clock: LabClock;
  restarting: boolean;
  onKillPress: () => void;
  onClockSkipped: (entry: TimelineEntry) => void;
};

export const BreakCard: React.FunctionComponent<BreakCardProps> = ({
  api,
  clock,
  restarting,
  onKillPress,
  onClockSkipped,
}) => {
  const lab = useObservable(api.lab);
  const skew = useObservable(clock.skew);

  const handleSkipPress = () => {
    clock.skip(SKIP_MILLISECONDS);
    onClockSkipped({
      id: `clock-${clock.skew.get()}`,
      at: clock.runtime.now(),
      tone: "warning",
      label: `Clock moved forward ${SKIP_MILLISECONDS / 1000} s`,
    });
  };

  return (
    <Card
      title="Break it"
      description="Each switch is something a real phone or server does. Everything starts healthy."
      icon={Flask}
    >
      {LAB_CONTROLS.map((control) => (
        <SwitchRow
          key={control.id}
          label={control.label}
          description={control.description}
          tone="danger"
          on={lab[control.id]}
          onPress={() =>
            api.lab.set({ ...lab, [control.id]: !lab[control.id] })
          }
        />
      ))}
      <View className="gap-1">
        <View className="flex-row flex-wrap gap-2">
          <ActionButton
            label="Kill the app"
            variant="danger"
            icon={Power}
            disabled={restarting}
            onPress={onKillPress}
          />
          <ActionButton
            label="Fast-forward 60 s"
            variant="neutral"
            icon={FastForward}
            onPress={handleSkipPress}
          />
        </View>
        <Text className="text-xs text-zinc-500 dark:text-zinc-400">
          Press either while a report is running. Killing shuts the app down
          cleanly and starts it again, but not the server, so the job resumes at
          once. After a real crash the job would stay locked to the dead run for
          60 s (its lease). Fast-forwarding skips that wait: Shift takes the job
          back and replays it.
        </Text>
        {skew === 0 ? null : (
          <Text className="text-xs text-zinc-500 dark:text-zinc-400">
            {`The clock is ${skew / 1000} s ahead. Look for "ignored as a duplicate" in what the server saw.`}
          </Text>
        )}
      </View>
      <ActionButton
        label="Reset the lab"
        variant="neutral"
        icon={ArrowCounterClockwise}
        onPress={api.reset}
      />
    </Card>
  );
};
