import type React from "react";
import { Text } from "react-native";
import { Receipt } from "phosphor-react-native/src/icons/Receipt";
import { useJob, useShift } from "@priemskiyyy/shift-react";
import { P, match } from "ts-pattern";
import { Card } from "src/components/Card/Card";
import { EmptyState } from "src/components/EmptyState/EmptyState";
import { ReceiptFacts } from "src/components/ReceiptFacts/ReceiptFacts";

type ReceiptCardProps = {
  receipt: string | null;
};

export const ReceiptCard: React.FunctionComponent<ReceiptCardProps> = ({
  receipt,
}) => {
  const jobs = useShift();
  const job = useJob(receipt === null ? null : jobs.job(receipt));

  return (
    <Card
      title="Latest receipt"
      description="Accepted, executed and confirmed are three separate facts."
      icon={Receipt}
    >
      {match(job)
        .with(null, () => (
          <EmptyState message="Nothing yet. Submit a report or a photo, and its receipt appears here." />
        ))
        .with({ status: "ready" }, ({ value }) => <ReceiptFacts job={value} />)
        .with({ status: "missing" }, () => (
          <EmptyState message="This job is no longer in storage." />
        ))
        .with({ status: "error" }, ({ error }) => (
          <Text className="text-sm text-rose-700 dark:text-rose-300">
            {error.message}
          </Text>
        ))
        .with(
          { status: P.union("uninitialized", "loading", "disposed") },
          () => <EmptyState message="Reading the job from storage..." />,
        )
        .exhaustive()}
    </Card>
  );
};
