import type React from "react";
import { Pressable, Text, View } from "react-native";
import { cva } from "class-variance-authority";
import { CREW_NAMES, crewSchema } from "example-shared";
import type { Crew } from "example-shared";
import { haptic } from "src/utils/haptic";
import { pressOnSpace } from "src/utils/pressOnSpace";

const crewButtonStyles = cva(
  "min-h-11 flex-1 items-center justify-center rounded-lg py-2 active:opacity-70",
  {
    variants: {
      selected: {
        true: "bg-sky-700",
        false: "bg-transparent",
      },
    },
  },
);

const crewLabelStyles = cva("text-sm font-semibold", {
  variants: {
    selected: {
      true: "text-white",
      false: "text-zinc-700 dark:text-zinc-300",
    },
  },
});

type CrewSwitcherProps = {
  crew: Crew | null;
  onCrewSelect: (crew: Crew) => void;
};

export const CrewSwitcher: React.FunctionComponent<CrewSwitcherProps> = ({
  crew,
  onCrewSelect,
}) => {
  const handleCrewPress = (option: Crew) => {
    haptic();
    onCrewSelect(option);
  };

  return (
    <View
      accessibilityRole="radiogroup"
      aria-label="Crew"
      className="flex-row gap-1 rounded-xl bg-zinc-100 p-1 dark:bg-zinc-800"
    >
      {crewSchema.options.map((option) => (
        <Pressable
          key={option}
          accessibilityRole="radio"
          aria-checked={option === crew}
          className={crewButtonStyles({ selected: option === crew })}
          onPress={() => handleCrewPress(option)}
          {...pressOnSpace(() => handleCrewPress(option))}
        >
          <Text className={crewLabelStyles({ selected: option === crew })}>
            {CREW_NAMES[option]}
          </Text>
        </Pressable>
      ))}
    </View>
  );
};
