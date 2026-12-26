import type React from "react";
import { View } from "react-native";

type ProgressBarProps = {
  fraction: number;
};

export const ProgressBar: React.FunctionComponent<ProgressBarProps> = ({
  fraction,
}) => {
  const percent = Math.round(Math.min(1, Math.max(0, fraction)) * 100);

  return (
    <View
      accessibilityRole="progressbar"
      aria-label="Progress"
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"
    >
      <View
        className="h-full rounded-full bg-sky-700 dark:bg-sky-400"
        style={{ width: `${percent}%` }}
      />
    </View>
  );
};
