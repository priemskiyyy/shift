import { useSyncExternalStore } from "react";
import { AppState } from "react-native";

const subscribe = (listener: () => void) => {
  const subscription = AppState.addEventListener("change", listener);

  return () => subscription.remove();
};

/** The application state as the OS reports it: active, inactive or background. */
export const useAppState = () =>
  useSyncExternalStore(
    subscribe,
    () => AppState.currentState,
    () => AppState.currentState,
  );
