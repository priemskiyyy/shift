import type React from "react";
import { Text, View } from "react-native";
import { Fact } from "src/components/Fact/Fact";

type DeliveryFactsProps = {
  title: string;
  note?: string;
  facts: Array<{ label: string; value: string }>;
};

export const DeliveryFacts: React.FunctionComponent<DeliveryFactsProps> = ({
  title,
  note,
  facts,
}) => (
  <View className="gap-2 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
    <Text className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
      {title}
    </Text>
    {note === undefined ? null : (
      <Text className="text-xs text-zinc-500 dark:text-zinc-400">{note}</Text>
    )}
    {facts.map(({ label, value }) => (
      <Fact key={label} label={label}>
        <Text className="max-w-full shrink font-mono text-xs text-zinc-800 dark:text-zinc-200">
          {value}
        </Text>
      </Fact>
    ))}
  </View>
);
