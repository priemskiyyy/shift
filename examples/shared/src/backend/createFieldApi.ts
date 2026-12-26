import type { FieldApi, FieldApiLab, NetworkEntry } from "../types/FieldApi";
import { createStore } from "../utils/createStore";
import { wait } from "../utils/wait";
import { FieldApiError } from "./FieldApiError";

const HEALTHY: FieldApiLab = {
  offline: false,
  serverDown: false,
  failNext: false,
  rejectNext: false,
  loseAnswerNext: false,
};

// A six-page report takes about nine seconds, long enough for a first-time reader to scroll to "Kill the app" before it ends.
const DEFAULT_LATENCY = 1500;

/** Creates the simulated backend. Latency is configurable so tests run without waiting. */
export const createFieldApi = (
  options: { latency?: number } = {},
): FieldApi => {
  const latency = options.latency ?? DEFAULT_LATENCY;
  const lab = createStore<FieldApiLab>(HEALTHY);
  const log = createStore<NetworkEntry[]>([]);
  const applied = new Set<string>();

  let sequence = 0;

  const record = (
    subject: string,
    key: string,
    outcome: NetworkEntry["outcome"],
  ) => {
    sequence += 1;
    log.set([...log.get().slice(-49), { id: sequence, subject, key, outcome }]);
  };

  const handle = async (
    subject: string,
    request: { key: string; signal: AbortSignal },
  ) => {
    await wait(latency, request.signal);

    const conditions = lab.get();

    if (conditions.serverDown) {
      record(subject, request.key, "unavailable");

      throw new FieldApiError(503, "Service unavailable");
    }

    if (conditions.failNext) {
      lab.set({ ...conditions, failNext: false });
      record(subject, request.key, "unavailable");

      throw new FieldApiError(503, "Service unavailable");
    }

    if (conditions.rejectNext) {
      lab.set({ ...conditions, rejectNext: false });
      record(subject, request.key, "rejected");

      throw new FieldApiError(422, "The server rejected this request");
    }

    const duplicate = applied.has(request.key);

    applied.add(request.key);

    if (conditions.loseAnswerNext) {
      lab.set({ ...conditions, loseAnswerNext: false });
      record(subject, request.key, "answer-lost");

      throw new FieldApiError(0, "The connection dropped before the answer");
    }

    if (duplicate) {
      record(subject, request.key, "duplicate");

      return;
    }

    record(subject, request.key, "applied");
  };

  return {
    lab,
    log,
    reset: () => lab.set(HEALTHY),
    submitPage: (request) => handle(`Page ${request.page}`, request),
    uploadPhoto: (request) => handle(`Photo ${request.name}`, request),
  };
};
