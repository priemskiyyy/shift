import type { AppStateLike } from "src/types/AppStateLike";

/** Options for `reactNativeRuntime`. */
export type ReactNativeRuntimeOptions = {
  /** React Native's `AppState`. */
  appState: AppStateLike;
  /** An application-owned UUID source, such as `Crypto.randomUUID` from `expo-crypto`. */
  randomUUID: () => string;
};
