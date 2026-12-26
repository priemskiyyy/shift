import type React from "react";
import { Pressable, Text, View } from "react-native";
import { cva } from "class-variance-authority";
import { haptic } from "src/utils/haptic";
import { pressOnSpace } from "src/utils/pressOnSpace";

const rowStyles = cva(
  "min-h-11 flex-row items-center justify-between gap-3 rounded-xl border p-3 active:opacity-70",
  {
    variants: {
      tone: {
        danger: "",
        positive: "",
      },
      on: {
        true: "",
        false: "border-zinc-200 dark:border-zinc-800",
      },
    },
    compoundVariants: [
      {
        tone: "danger",
        on: true,
        className:
          "border-rose-300 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/40",
      },
      {
        tone: "positive",
        on: true,
        className:
          "border-emerald-300 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40",
      },
    ],
  },
);

const trackStyles = cva("h-5 w-9 justify-center rounded-full px-0.5", {
  variants: {
    tone: { danger: "", positive: "" },
    on: {
      true: "items-end",
      false: "items-start bg-zinc-300 dark:bg-zinc-700",
    },
  },
  compoundVariants: [
    { tone: "danger", on: true, className: "bg-rose-600" },
    { tone: "positive", on: true, className: "bg-emerald-600" },
  ],
});

type SwitchRowProps = {
  label: string;
  description: string;
  tone: "danger" | "positive";
  on: boolean;
  onPress: () => void;
};

/** A labelled switch. `tone` says what "on" means: a fault the lab injects, or a setting the app enables. */
export const SwitchRow: React.FunctionComponent<SwitchRowProps> = ({
  label,
  description,
  tone,
  on,
  onPress,
}) => {
  const handlePress = () => {
    haptic();
    onPress();
  };

  return (
    <Pressable
      accessibilityRole="switch"
      aria-checked={on}
      className={rowStyles({ tone, on })}
      onPress={handlePress}
      {...pressOnSpace(handlePress)}
    >
      <View className="flex-1 gap-0.5">
        <Text className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
          {label}
        </Text>
        <Text className="text-xs text-zinc-600 dark:text-zinc-400">
          {description}
        </Text>
      </View>
      <View className={trackStyles({ tone, on })}>
        <View className="h-4 w-4 rounded-full bg-white" />
      </View>
    </Pressable>
  );
};
