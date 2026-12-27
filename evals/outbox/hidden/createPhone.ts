import type { QueueAdapter } from "@priemskiyyy/shift";
import { ShiftError } from "@priemskiyyy/shift/adapter";
import { createMockQueue, createMockRuntime } from "@priemskiyyy/shift/mock";
import { createOutbox } from "src/createOutbox";
import type { Api, Storage } from "src/types";

type Stored = { account: string; key: string; text: string };

/** A phone, its storage and a server that can be away, busy, slow to say so, or lose its answer. */
export const createPhone = () => {
  const runtime = createMockRuntime({ now: 1_800_000_000_000 });
  const kept = new Map<string, string>();
  const stored: Stored[] = [];
  const asked: Stored[] = [];
  const pages: { account: string; page: number }[] = [];
  const signals: AbortSignal[] = [];
  const queue = createMockQueue();

  const phone = {
    runtime,
    stored,
    asked,
    pages,
    signals,
    /** What the server does with a message. */
    server: "works",
    /** The storage of the queue commits the next enqueue, and its answer is lost. */
    isUnheard: false,
    lastPage: 60,
  };

  const wait = (milliseconds: number) =>
    new Promise<void>((resolve) => {
      runtime.setTimer(resolve, milliseconds);
    });

  const api: Api = {
    sendMessage: async ({ account, key, text, signal }) => {
      const request = { account, key, text };

      asked.push(request);
      signals.push(signal);

      if (phone.server === "hangs") {
        // As fetch does it: only the caller can end it.
        return new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(new Error("Aborted.")));
        });
      }

      if (phone.server === "away") {
        throw new Error("Nobody answers.");
      }

      if (phone.server === "busy") {
        return "busy";
      }

      if (phone.server === "refuses") {
        return "refused";
      }

      if (!stored.some((other) => other.key === key)) {
        stored.push(request);
      }

      if (phone.server === "loses its answer") {
        throw new Error("The connection broke.");
      }

      return "stored";
    },
    backupPage: async ({ account, page, signal }) => {
      pages.push({ account, page });
      signals.push(signal);
      await wait(1000);

      return { isLast: page === phone.lastPage };
    },
  };

  const storage: Storage = {
    get: (name) => kept.get(name) ?? null,
    set: (name, value) => {
      if (value === null) {
        kept.delete(name);

        return;
      }

      kept.set(name, value);
    },
  };

  const troubled: QueueAdapter = {
    ...queue,
    open: async (request) => {
      const session = await queue.open(request);
      const { submit, readSubmission } = session;
      let isDeaf = false;

      session.submit = async (submission) => {
        const answer = await submit(submission);

        if (phone.isUnheard) {
          phone.isUnheard = false;
          isDeaf = true;

          throw new ShiftError({
            code: "SUBMISSION_UNKNOWN",
            message: "The answer was lost.",
          });
        }

        return answer;
      };

      session.readSubmission = async (scope, id) => {
        if (isDeaf) {
          isDeaf = false;

          throw new ShiftError({ code: "QUEUE_IO", message: "Not now." });
        }

        return readSubmission(scope, id);
      };

      return session;
    },
  };

  /** Small steps, so that everything that waits for a turn gets one. */
  const pass = async (seconds: number) => {
    for (let step = 0; step < seconds * 2; step += 1) {
      await runtime.advance(500);
    }
  };

  const open = () => createOutbox({ runtime, queue: troubled, storage, api });

  return Object.assign(phone, { pass, open });
};
