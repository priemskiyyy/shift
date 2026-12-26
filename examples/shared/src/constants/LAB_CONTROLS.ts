import type { FieldApiLab } from "../types/FieldApi";
import { RETRY } from "./RETRY";

export const LAB_CONTROLS: Array<{
  id: keyof FieldApiLab;
  label: string;
  description: string;
}> = [
  {
    id: "offline",
    label: "Go offline",
    description:
      "The device loses its connection. Jobs wait without trying and resume on their own.",
  },
  {
    id: "serverDown",
    label: "Server is down",
    description: `Every request gets a 503. Shift retries ${RETRY.maxRetries} times (about 30 s), then stops.`,
  },
  {
    id: "failNext",
    label: "Fail next request",
    description:
      "One 503, then healthy. Shift retries and the report finishes.",
  },
  {
    id: "rejectNext",
    label: "Reject next request",
    description:
      "One 422. The server said no, so Shift stops and never retries.",
  },
  {
    id: "loseAnswerNext",
    label: "Lose the answer",
    description:
      "The server applies the request but the reply is lost. Shift retries and the server ignores the repeat.",
  },
];
