import type React from "react";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { CaretDown } from "phosphor-react-native/src/icons/CaretDown";
import { CaretRight } from "phosphor-react-native/src/icons/CaretRight";
import { OUTCOME_LEGEND } from "example-shared";
import { JobStateBadge } from "src/components/JobStateBadge/JobStateBadge";
import { useScheme } from "src/hooks/useScheme";
import { getToneColor } from "src/utils/getToneColor";

/** Every state a job can be in, kept out of the way until someone asks. */
export const StateGlossary: React.FunctionComponent = () => {
  const scheme = useScheme();
  const [open, setOpen] = useState(false);
  const Caret = open ? CaretDown : CaretRight;

  return (
    <View className="gap-2">
      <Pressable
        accessibilityRole="button"
        aria-expanded={open}
        className="min-h-11 flex-row items-center gap-2 active:opacity-70"
        onPress={() => setOpen(!open)}
      >
        <Caret size={14} weight="bold" color={getToneColor("info", scheme)} />
        <Text className="text-sm font-semibold text-sky-700 dark:text-sky-300">
          What do these states mean?
        </Text>
      </Pressable>
      {open ? (
        <View className="gap-2">
          {OUTCOME_LEGEND.map(({ state, meaning }) => (
            <View key={state} className="flex-row items-start gap-3">
              <View className="w-28">
                <JobStateBadge state={state} />
              </View>
              <Text className="flex-1 text-sm text-zinc-600 dark:text-zinc-400">
                {meaning}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
};
