import type { JobBlocker } from "src/types/JobBlocker";
import type { ShiftRuntime } from "src/types/ShiftRuntime";

type GetForegroundBlockersOptions = {
  state: ReturnType<ShiftRuntime["appState"]>;
  requested: boolean;
};

export const getForegroundBlockers = (
  options: GetForegroundBlockersOptions,
): JobBlocker[] => {
  if (options.state !== "active") {
    return [{ kind: "foreground", reason: "inactive" }];
  }

  if (!options.requested) {
    return [{ kind: "foreground", reason: "stopped" }];
  }

  return [];
};
