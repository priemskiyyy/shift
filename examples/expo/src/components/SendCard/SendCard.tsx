import type React from "react";
import { View } from "react-native";
import { Camera } from "phosphor-react-native/src/icons/Camera";
import { FileText } from "phosphor-react-native/src/icons/FileText";
import { useShift } from "@priemskiyyy/shift-react";
import { CREW_NAMES, enqueueRecovering } from "example-shared";
import type { Crew, CrewSessionValue } from "example-shared";
import type { Answer } from "src/state/Answer";
import { ActionButton } from "src/components/ActionButton/ActionButton";
import { Card } from "src/components/Card/Card";
import { CrewSwitcher } from "src/components/CrewSwitcher/CrewSwitcher";
import { HintStrip } from "src/components/HintStrip/HintStrip";
import { JobList } from "src/components/JobList/JobList";
import { StateGlossary } from "src/components/StateGlossary/StateGlossary";

type SendCardProps = {
  crew: CrewSessionValue | null;
  hint: string | null;
  photos: number;
  onCrewSelect: (crew: Crew) => void;
  onAnswer: (
    subject: "report" | "photo",
    answer: Answer,
    saved: string,
  ) => void;
  onFailure: (message: string) => void;
};

const getDefaultHint = (crew: CrewSessionValue | null) => {
  if (crew === null) {
    return "Pick a crew first. Switching crews ends the other crew's session.";
  }

  return `${CREW_NAMES[crew.crew]} is active. Submit a report: it is saved on this device first.`;
};

export const SendCard: React.FunctionComponent<SendCardProps> = ({
  crew,
  hint,
  photos,
  onCrewSelect,
  onAnswer,
  onFailure,
}) => {
  const jobs = useShift();

  const handleReportPress = () => {
    if (crew === null) {
      return;
    }

    enqueueRecovering((recovery) =>
      jobs
        .task("report")
        .enqueue({ pages: 6 }, { owner: crew.owner, ...recovery }),
    )
      .then((answer) =>
        onAnswer(
          "report",
          answer,
          "Saved on this device. It runs whenever the network allows.",
        ),
      )
      .catch((failure: Error) => onFailure(failure.message));
  };

  const handlePhotoPress = () => {
    if (crew === null) {
      return;
    }

    const name = `roof-${photos + 1}`;

    enqueueRecovering((recovery) =>
      jobs.task("photo").enqueue({ name }, { owner: crew.owner, ...recovery }),
    )
      .then((answer) =>
        onAnswer(
          "photo",
          answer,
          `Photo ${name} saved. It uploads exactly once.`,
        ),
      )
      .catch((failure: Error) => onFailure(failure.message));
  };

  return (
    <Card
      title="Send"
      description="Reports and photos are saved on the device first, then sent when the network allows."
      icon={FileText}
    >
      <CrewSwitcher crew={crew?.crew ?? null} onCrewSelect={onCrewSelect} />
      <HintStrip message={hint ?? getDefaultHint(crew)} />
      <View className="flex-row flex-wrap gap-2">
        <ActionButton
          label="Submit a report"
          variant="primary"
          icon={FileText}
          disabled={crew === null}
          onPress={handleReportPress}
        />
        <ActionButton
          label="Upload a photo"
          variant="neutral"
          icon={Camera}
          disabled={crew === null}
          onPress={handlePhotoPress}
        />
      </View>
      <JobList onFailure={onFailure} />
      <StateGlossary />
    </Card>
  );
};
