import type React from "react";
import { Broadcast } from "phosphor-react-native/src/icons/Broadcast";
import {
  useObservable,
  useShift,
  useShiftStatus,
} from "@priemskiyyy/shift-react";
import { match } from "ts-pattern";
import type { DispatchMode } from "src/shift/DispatchMode";
import { Card } from "src/components/Card/Card";
import { DeliveryFacts } from "src/components/DeliveryFacts/DeliveryFacts";
import { SwitchRow } from "src/components/SwitchRow/SwitchRow";
import { useAppState } from "src/hooks/useAppState";
import { FACT_LABELS } from "src/utils/constants/FACT_LABELS";

type DeliveryCardProps = {
  mode: DispatchMode;
  onFailure: (message: string) => void;
};

export const DeliveryCard: React.FunctionComponent<DeliveryCardProps> = ({
  mode,
  onFailure,
}) => {
  const jobs = useShift();
  const status = useShiftStatus();
  // Facts are null until storage opens, and the status above re-renders this card when it does.
  const { kind, capabilities, facts } = jobs.storage;
  const appState = useAppState();
  const background = useObservable(jobs.background.status);
  const enabled = background.status === "ready" && background.desired.enabled;

  const backgroundFacts = match(background)
    .with({ status: "ready" }, ({ desired, observed }) => [
      { label: "Wanted", value: desired.enabled ? "enabled" : "disabled" },
      { label: "Registered", value: observed.registered.toString() },
      { label: "Availability", value: observed.availability },
      { label: "Wake time", value: "not promised by the OS" },
    ])
    .with({ status: "unconfigured" }, () => [
      {
        label: "Status",
        value:
          mode === "web"
            ? "not available on the web"
            : "no scheduler configured",
      },
    ])
    .with({ status: "uninitialized" }, () => [
      { label: "Status", value: "reading native state" },
    ])
    .with({ status: "disposed" }, () => [{ label: "Status", value: "stopped" }])
    .exhaustive();

  const handleBackgroundPress = () => {
    const change = enabled
      ? jobs.background.disable()
      : jobs.background.enable();

    change.catch((failure: Error) => onFailure(failure.message));
  };

  return (
    <Card
      title="How Shift delivers"
      description="Storage, foreground and background delivery are independent of each other."
      icon={Broadcast}
    >
      <DeliveryFacts
        title="Storage"
        note="What the storage engine reported when it opened. Journal and synchronous show how a commit is made durable."
        facts={[
          { label: "Status", value: status.status },
          { label: "Adapter", value: kind },
          { label: "Persistence", value: capabilities.persistence },
          ...Object.entries(facts ?? {}).map(([key, value]) => ({
            label: FACT_LABELS[key] ?? key,
            value: `${value}`,
          })),
        ]}
      />
      <DeliveryFacts
        title="Foreground"
        facts={[
          { label: "App state", value: appState },
          {
            label: "Runs jobs",
            value: appState === "active" ? "yes" : "paused",
          },
        ]}
      />
      <DeliveryFacts title="Background" facts={backgroundFacts} />
      {background.status === "ready" ? (
        <SwitchRow
          label="Allow background delivery"
          description="Asks the OS to wake the app. When, and whether, is its decision."
          tone="positive"
          on={enabled}
          onPress={handleBackgroundPress}
        />
      ) : null}
    </Card>
  );
};
