import { registerRootComponent } from "expo";
import { AppState } from "react-native";
import { Evidence } from "src/Evidence";
import { record } from "src/journal/record";
import { createWakeShift } from "src/shift/createWakeShift";
import { followPlan } from "src/trigger/followPlan";

record("launch", { appState: AppState.currentState });

// Defined at bundle entry, so a wake can run before React mounts, or without it.
const wake = createWakeShift();

AppState.addEventListener("change", (state) => record("app-state", { state }));

followPlan().catch((error: Error) =>
  record("plan-failed", { message: error.message }),
);

registerRootComponent(() => <Evidence wake={wake} />);
