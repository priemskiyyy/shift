import type React from "react";
import { Text, View } from "react-native";
import { Cloud } from "phosphor-react-native/src/icons/Cloud";
import { useObservable } from "@priemskiyyy/shift-react";
import { NETWORK_OUTCOME_WORDS, describeRequest } from "example-shared";
import type { FieldApi } from "example-shared";
import { Badge } from "src/components/Badge/Badge";
import { Card } from "src/components/Card/Card";
import { EmptyState } from "src/components/EmptyState/EmptyState";

type ServerLogCardProps = {
  api: FieldApi;
};

export const ServerLogCard: React.FunctionComponent<ServerLogCardProps> = ({
  api,
}) => {
  const entries = useObservable(api.log);

  return (
    <Card
      title="What the server saw"
      description="Every request the simulated server answered, newest first, including repeats it ignored."
      icon={Cloud}
    >
      {entries.length === 0 ? (
        <EmptyState message="Nothing yet. Requests appear here as a job runs." />
      ) : (
        <View role="list" aria-label="Requests" className="gap-2">
          {entries
            .slice(-8)
            .reverse()
            .map((entry) => (
              <View
                key={entry.id}
                role="listitem"
                className="flex-row items-center justify-between gap-3"
              >
                <Text className="flex-1 text-sm text-zinc-700 dark:text-zinc-300">
                  {describeRequest(entry)}
                </Text>
                <Badge tone={NETWORK_OUTCOME_WORDS[entry.outcome].tone}>
                  {NETWORK_OUTCOME_WORDS[entry.outcome].badge}
                </Badge>
              </View>
            ))}
        </View>
      )}
    </Card>
  );
};
