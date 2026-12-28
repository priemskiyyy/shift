import { AppState } from "react-native";
import * as Crypto from "expo-crypto";
import { reactNativeRuntime } from "@priemskiyyy/shift-react-native";

export const runtime = reactNativeRuntime({
  appState: AppState,
  randomUUID: Crypto.randomUUID,
});
