import type { ShiftRuntime } from "@priemskiyyy/shift";

import type { AppStateStatus } from "src/types/internal/AppStateStatus";

/** What each status React Native reports means to Shift, which admits foreground work only for `active`; an app extension has no app lifecycle, so `extension` is `unknown`. */
export const APP_STATES: Record<
  AppStateStatus,
  ReturnType<ShiftRuntime["appState"]>
> = Object.freeze<Record<AppStateStatus, ReturnType<ShiftRuntime["appState"]>>>(
  {
    active: "active",
    inactive: "inactive",
    background: "background",
    unknown: "unknown",
    extension: "unknown",
  },
);
