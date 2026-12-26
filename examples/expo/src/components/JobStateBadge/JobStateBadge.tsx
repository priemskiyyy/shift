import type React from "react";
import type { JobState } from "@priemskiyyy/shift";
import { formatJobState, getJobTone } from "example-shared";
import { Badge } from "src/components/Badge/Badge";

type JobStateBadgeProps = {
  state: JobState;
};

export const JobStateBadge: React.FunctionComponent<JobStateBadgeProps> = ({
  state,
}) => <Badge tone={getJobTone(state)}>{formatJobState(state)}</Badge>;
