import type React from "react";
import type { DispatchMode } from "src/shift/DispatchMode";
import { Badge } from "src/components/Badge/Badge";
import { MODE_WORDS } from "src/utils/constants/MODE_WORDS";

type ModePillProps = {
  mode: DispatchMode;
};

export const ModePill: React.FunctionComponent<ModePillProps> = ({ mode }) => (
  <Badge tone={mode === "device" ? "positive" : "info"}>
    {MODE_WORDS[mode]}
  </Badge>
);
