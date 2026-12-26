/** What enqueueing a report or a photo answered, reduced to what the app reads. */
export type Answer =
  | { status: "accepted"; job: { id: string } }
  | { status: "rejected"; error: { code: string } }
  | { status: "unknown"; request: { id: string } };
