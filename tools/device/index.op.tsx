import { registerRootComponent } from "expo";
import { AppState, Text } from "react-native";
import type { Check } from "src/cases/Check";
import { checkOpEngine } from "src/cases/checkOpEngine";
import { writeCarried } from "src/cases/writeCarried";
import { record } from "src/journal/record";

// The build without expo-sqlite: with both libraries in one app, op-sqlite reads the version text of the other one.
record("launch", { appState: AppState.currentState, build: "op-sqlite only" });

const run = async (name: string, check: () => Promise<Check[]>) => {
  try {
    const checks = await check();
    const pass = checks.every((result) => result.pass);

    record("case-finished", { case: name, pass, checks });
  } catch (error) {
    record("case-finished", { case: name, pass: false, error: `${error}` });
  }
};

run("op-engine-alone", checkOpEngine)
  .then(() => run("carried-write", writeCarried))
  .catch((error: Error) => record("case-lost", { message: error.message }));

registerRootComponent(() => (
  <Text style={{ padding: 64 }}>Shift evidence, op-sqlite only</Text>
));
