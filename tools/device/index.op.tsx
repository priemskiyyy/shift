import { registerRootComponent } from "expo";
import { AppState, Text } from "react-native";
import { checkOpEngine } from "src/cases/checkOpEngine";
import { judgeCase } from "src/cases/judgeCase";
import { writeCarried } from "src/cases/writeCarried";
import { record } from "src/journal/record";

// The build without expo-sqlite: with both libraries in one app, op-sqlite reads the version text of the other one.
record("launch", { appState: AppState.currentState, build: "op-sqlite only" });

judgeCase("op-engine-alone", checkOpEngine)
  .then(() => judgeCase("carried-write", writeCarried))
  .catch((error: Error) => record("case-lost", { message: error.message }));

registerRootComponent(() => (
  <Text style={{ padding: 64 }}>Shift evidence, op-sqlite only</Text>
));
