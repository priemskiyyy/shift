import type React from "react";
import { Text, View } from "react-native";
import { useJob, useShift } from "@priemskiyyy/shift-react";
import { match } from "ts-pattern";
import { GuideStep } from "src/components/GuideStep/GuideStep";
import { Heading } from "src/components/Heading/Heading";

type HeroProps = {
  receipt: string | null;
  restarts: number;
};

export const Hero: React.FunctionComponent<HeroProps> = ({
  receipt,
  restarts,
}) => {
  const jobs = useShift();
  const job = useJob(receipt === null ? null : jobs.job(receipt));

  // A job that ran again after a restart and still finished is the proof the guide is after.
  const resumed = match(job)
    .with(
      { status: "ready" },
      ({ value }) =>
        restarts > 0 &&
        value.state === "succeeded" &&
        value.counts.execution >= 2,
    )
    .otherwise(() => false);

  return (
    <View className="gap-4">
      <View className="gap-1">
        <Text className="text-xs font-semibold uppercase tracking-wide text-sky-700 dark:text-sky-300">
          A Shift demo
        </Text>
        <Heading level={1}>Field reports that survive dead zones</Heading>
        <Text className="text-base text-zinc-600 dark:text-zinc-400">
          Shift Dispatch saves each report on the device first, then keeps
          trying until the server confirms it.
        </Text>
      </View>
      <View role="list" aria-label="How to use this page" className="gap-3">
        <GuideStep
          number={1}
          title="Submit a report"
          description="It is saved on the device before anything is sent."
          done={receipt !== null}
        />
        <GuideStep
          number={2}
          title="Kill the app mid-job"
          description="Press Kill the app below while the report runs."
          done={restarts > 0}
        />
        <GuideStep
          number={3}
          title="Watch it resume"
          description="It continues from its last page, and the server applies every page once."
          done={resumed}
        />
      </View>
    </View>
  );
};
