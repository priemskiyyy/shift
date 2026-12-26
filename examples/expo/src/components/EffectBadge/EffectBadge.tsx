import type React from "react";
import type { JobView } from "@priemskiyyy/shift";
import { formatEffect, getEffectTone } from "example-shared";
import { Badge } from "src/components/Badge/Badge";

type EffectBadgeProps = {
  outcome: JobView["effect"]["outcome"];
};

export const EffectBadge: React.FunctionComponent<EffectBadgeProps> = ({
  outcome,
}) => <Badge tone={getEffectTone(outcome)}>{formatEffect(outcome)}</Badge>;
