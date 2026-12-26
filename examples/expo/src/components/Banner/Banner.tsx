import type React from "react";
import { Text, View } from "react-native";
import { cva } from "class-variance-authority";
import { ActionButton } from "src/components/ActionButton/ActionButton";

const bannerStyles = cva("flex-row items-center gap-3 rounded-xl p-3", {
  variants: {
    tone: {
      danger: "bg-rose-50 dark:bg-rose-950/40",
      info: "bg-sky-50 dark:bg-sky-950/40",
    },
  },
});

const messageStyles = cva("min-w-0 flex-1 text-sm", {
  variants: {
    tone: {
      danger: "text-rose-800 dark:text-rose-200",
      info: "text-sky-900 dark:text-sky-200",
    },
  },
});

type BannerProps = {
  tone: "danger" | "info";
  message: string;
  onDismissPress?: () => void;
};

export const Banner: React.FunctionComponent<BannerProps> = ({
  tone,
  message,
  onDismissPress,
}) => (
  <View
    accessibilityRole={tone === "danger" ? "alert" : "none"}
    accessibilityLiveRegion="polite"
    className={bannerStyles({ tone })}
  >
    <Text className={messageStyles({ tone })}>{message}</Text>
    {onDismissPress === undefined ? null : (
      <ActionButton
        label="Dismiss"
        variant="neutral"
        onPress={onDismissPress}
      />
    )}
  </View>
);
