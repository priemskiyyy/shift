/** The part of Expo's global that names the native core an app was built with. The native side installs it before the bundle runs. */
export type ExpoGlobalLike = {
  expoModulesCoreVersion?: { major: number } | undefined;
};
