/**
 * The part of React Native's `AppState` the runtime reads. Pass `AppState`.
 * `currentState` is a plain `string | null | undefined`, as React Native 0.87
 * and the strict TypeScript API declare it, although `AppStateStatus` is still
 * a closed union; the runtime maps anything it does not recognize to
 * `"unknown"`. `isAvailable` is false where the native module is missing, and
 * there `addEventListener` throws on React Native, so the runtime never calls
 * it. It may also answer nothing, as react-native-web does where the page has
 * no visibility state.
 *
 * @example
 * ```ts
 * import { AppState } from "react-native";
 *
 * const appState: AppStateLike = AppState;
 * ```
 */
export type AppStateLike = {
  currentState: string | null | undefined;
  isAvailable: boolean;
  addEventListener: (
    event: "change",
    listener: () => void,
  ) => { remove: () => void } | undefined;
};
