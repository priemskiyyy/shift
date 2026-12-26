import type { Store } from "./Store";

/** The only switches that break the example; the default state is healthy. */
export type FieldApiLab = {
  /** The device has no connection, so Shift's network evidence says offline and jobs wait. */
  offline: boolean;
  /** Every request reaches the server and gets a 503. */
  serverDown: boolean;
  failNext: boolean;
  rejectNext: boolean;
  loseAnswerNext: boolean;
};

export type NetworkEntry = {
  id: number;
  /** What was sent, such as "Page 3" or "Photo roof-1". */
  subject: string;
  key: string;
  outcome: "applied" | "duplicate" | "unavailable" | "rejected" | "answer-lost";
};

type Request = { key: string; signal: AbortSignal };

/** A simulated field backend that applies every effect key once. */
export type FieldApi = {
  lab: Store<FieldApiLab>;
  log: Store<NetworkEntry[]>;
  /** Switches every lab fault off. The log and what the server applied stay. */
  reset: () => void;
  submitPage: (request: Request & { page: number }) => Promise<void>;
  uploadPhoto: (request: Request & { name: string }) => Promise<void>;
};
