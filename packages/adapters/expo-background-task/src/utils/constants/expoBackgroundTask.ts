/** The adapter kind, Expo's status and result codes, the first SDK that hands over an expiration, and the limits of time. */
export const EXPO_BACKGROUND_TASK = {
  kind: "expo-background-task",
  status: { restricted: 1, available: 2 },
  result: { success: 1, failed: 2 },
  maxIdLength: 200,
  minute: 60_000,
  interval: 15 * 60_000,
  budget: 20_000,
  expirationSdk: 58,
  expirationGrace: 2000,
};
