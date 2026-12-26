import type React from "react";
import { Text, View } from "react-native";
import { useJobs, useShift } from "@priemskiyyy/shift-react";
import { match } from "ts-pattern";
import type { DispatchMode } from "src/shift/DispatchMode";
import { Badge } from "src/components/Badge/Badge";
import { ModePill } from "src/components/ModePill/ModePill";

type HeaderProps = {
  mode: DispatchMode;
  wide: boolean;
};

export const Header: React.FunctionComponent<HeaderProps> = ({
  mode,
  wide,
}) => {
  const jobs = useShift();

  const pending = useJobs(
    jobs.query({ states: ["queued", "blocked", "running"], limit: 50 }),
  );

  const active = match(pending)
    .with({ status: "ready" }, ({ value }) => value.items.length)
    .otherwise(() => 0);

  return (
    <View
      className={wide ? "flex-row items-center justify-between gap-2" : "gap-2"}
    >
      <Text className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
        Shift Dispatch
      </Text>
      <View
        accessibilityLiveRegion="polite"
        className="flex-row flex-wrap items-center gap-2"
      >
        <ModePill mode={mode} />
        <Badge tone={active === 0 ? "neutral" : "info"}>
          {`${active} in progress`}
        </Badge>
      </View>
    </View>
  );
};
