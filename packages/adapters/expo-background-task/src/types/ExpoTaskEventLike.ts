/** The event Expo's task manager hands a background task callback. */
export type ExpoTaskEventLike = {
  error: { code: string | number; message: string } | null;
  executionInfo: { eventId: string; taskName: string };
};
