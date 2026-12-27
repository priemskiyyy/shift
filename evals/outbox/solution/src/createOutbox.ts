import type { QueueAdapter, ShiftRuntime } from "@priemskiyyy/shift";
import { PermanentJobError, Shift, task } from "@priemskiyyy/shift";
import { z } from "zod";
import type { Api, Storage } from "src/types";

const sessionSchema = z.object({ account: z.string(), generation: z.string() });

type Session = z.infer<typeof sessionSchema>;

const SESSION = "session";

const getOwner = ({ account, generation }: Session) => ({
  key: ["account", account],
  generation,
});

const getAccount = (key: (string | number | boolean | null)[]) =>
  z.tuple([z.literal("account"), z.string()]).parse(key)[1];

export const createOutbox = (options: {
  runtime: ShiftRuntime;
  queue: QueueAdapter;
  storage: Storage;
  api: Api;
}) => {
  const { runtime, queue, storage, api } = options;
  const retry = { maxRetries: 1000 };

  const jobs = new Shift({
    namespace: "outbox-v1",
    runtime,
    queue,
    tasks: {
      message: task({
        owned: true,
        input: z.object({ text: z.string() }),
        retry,
        timeout: { seconds: 10 },
        run: async ({ text }, context) => {
          const answer = await api.sendMessage({
            account: getAccount(context.owner.key),
            key: context.effect.key,
            text,
            signal: context.signal,
          });

          if (answer === "refused") {
            throw new PermanentJobError("The server refuses this message.");
          }

          if (answer === "busy") {
            throw new Error("The server is busy.");
          }
        },
      }),
      backup: task({
        owned: true,
        checkpoint: z.object({ page: z.number() }),
        retry,
        run: async (_input, context) => {
          let page = context.checkpoint?.page ?? 0;

          while (!context.shouldYield()) {
            const { isLast } = await api.backupPage({
              account: getAccount(context.owner.key),
              page,
              signal: context.signal,
            });

            if (isLast) {
              return;
            }

            page += 1;
            await context.saveCheckpoint({ page });
          }

          return context.yield();
        },
      }),
    },
  });

  const readSession = (): Session | null => {
    const kept = storage.get(SESSION);

    return kept === null ? null : sessionSchema.parse(JSON.parse(kept));
  };

  const signOut = async () => {
    const session = readSession();

    if (session === null) {
      return;
    }

    await jobs.owners.get(getOwner(session)).revoke();
    storage.set(SESSION, null);
  };

  return {
    launch: async () => {
      const session = readSession();

      if (session !== null) {
        await jobs.owners.activate(getOwner(session));
      }

      await jobs.start();
    },
    signIn: async (account: string) => {
      await signOut();

      const session = { account, generation: runtime.randomUUID() };

      storage.set(SESSION, JSON.stringify(session));
      await jobs.owners.activate(getOwner(session));
    },
    signOut,
    send: async (message: {
      id: string;
      text: string;
    }): Promise<"queued" | "refused"> => {
      const session = readSession();

      if (session === null) {
        return "refused";
      }

      const enqueue = () =>
        jobs.task("message").enqueue(
          { text: message.text },
          {
            owner: jobs.owners.get(getOwner(session)),
            request: { id: message.id },
            effect: { key: `${session.account}/${message.id}` },
          },
        );

      const first = await enqueue();
      const answer = first.status === "unknown" ? await enqueue() : first;

      // Still unknown is not certain, so it is no refusal.
      return answer.status === "rejected" ? "refused" : "queued";
    },
    backup: async () => {
      const session = readSession();

      if (session === null) {
        return;
      }

      await jobs.task("backup").enqueue({
        owner: jobs.owners.get(getOwner(session)),
        dedupe: { key: ["backup"], mode: "join-active" },
      });
    },
    close: () => jobs.dispose(),
  };
};
