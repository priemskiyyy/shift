/** The adapter kind, Expo's status and result codes, and the interval and time limits the OS enforces. */
export const EXPO_BACKGROUND_TASK = {
  kind: "expo-background-task",
  status: { restricted: 1, available: 2 },
  result: { success: 1, failed: 2 },
  maxIdLength: 200,
  minute: 60_000,
  interval: 15 * 60_000,
  budget: 20_000,
};
