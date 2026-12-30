---
name: durable-jobs
description: "Use when an app has work that must survive a restart with @priemskiyyy/shift: declaring tasks, enqueueing jobs and handling all three answers, retries, checkpoints for long work, sending an effect that must not happen twice, one account's jobs and signing out, starting on launch, background wakes, reading a job in the UI, and testing all of it without sleeping. Not for writing a storage or scheduler adapter (write-adapter)."
metadata:
  purpose: "Teach that a stored job is no execution and an execution is no remote effect: every enqueue has three answers, a handler can run again at any moment and says so to the server with the effect key, and a job belongs to the owner generation it was enqueued under."
  type: core
  library: "@priemskiyyy/shift"
  library_version: "0.1.0-rc.2"
sources:
  - src/utils/Shift.ts
  - src/utils/task.ts
  - src/types/EnqueueResult.ts
  - src/types/TaskContext.ts
  - src/types/SubmissionOptions.ts
  - src/utils/internal/owners/OwnerHandle.ts
  - priemskiyyy/shift:docs/tasks.md
  - priemskiyyy/shift:docs/lifecycle.md
  - priemskiyyy/shift:docs/expo.md
  - priemskiyyy/shift:docs/ownership.md
  - priemskiyyy/shift:docs/testing.md
  - priemskiyyy/shift:docs/troubleshooting.md
---

# Durable jobs

Shift stores a job, and runs it when the host allows it. Storing, running and what happened on a server are three things, and none implies the next. A handler can be cut off at any line and called again later, so it is written to be called twice.

## Rules

- Create one `Shift` at module scope and import it. Never create one in a component or for each call.
- Call `start()` on every launch. Nothing starts by itself, and `wait()` starts nothing.
- Branch on all three answers of `enqueue()`. It never throws for a runtime condition (see Enqueue).
- Give a request that must not repeat a `request.id` of your own, stored before you enqueue.
- Send `context.effect.key` to the server with every write (see Handlers).
- Set `retry: { maxRetries }`. It is 0 by default, so the first error is final.
- Put work of an account into an `owned` task, and `revoke()` its owner at sign-out (see Accounts).
- Store references in a job and never tokens: its payload is plain text on the device.

## Setup

```ts
// src/jobs.ts
import * as Crypto from "expo-crypto";
import * as SQLite from "expo-sqlite";
import { AppState } from "react-native";
import { z } from "zod";
import {
  PermanentJobError,
  RetryableJobError,
  Shift,
  task,
} from "@priemskiyyy/shift";
import { expoSqlite } from "@priemskiyyy/shift-expo-sqlite";
import { reactNativeRuntime } from "@priemskiyyy/shift-react-native";

declare const api: {
  sendMessage: (
    message: { chat: string; text: string },
    options: { account: string; idempotencyKey: string; signal: AbortSignal },
  ) => Promise<
    | { status: "ok" }
    | { status: "invalid" }
    | { status: "busy"; seconds: number }
  >;
};

export const jobs = new Shift({
  namespace: "app-v1",
  runtime: reactNativeRuntime({
    appState: AppState,
    randomUUID: Crypto.randomUUID,
  }),
  queue: expoSqlite({ sdk: SQLite, database: { name: "shift.db" } }),
  tasks: {
    sendMessage: task({
      owned: true,
      input: z.object({ chat: z.string(), text: z.string() }),
      retry: { maxRetries: 5 },
      timeout: "15s",
      run: async (message, context) => {
        const [, account] = z
          .tuple([z.literal("account"), z.string()])
          .parse(context.owner.key);

        const answer = await api.sendMessage(message, {
          account,
          idempotencyKey: context.effect.key,
          signal: context.signal,
        });

        if (answer.status === "invalid") {
          throw new PermanentJobError("The server refuses this message.");
        }

        if (answer.status === "busy") {
          throw new RetryableJobError("Busy.", `${answer.seconds}s`);
        }
      },
    }),
  },
});
```

```ts
// src/launch.ts
import { jobs } from "src/jobs";

await jobs.start();
```

## Core patterns

### Enqueue

```ts
import type { TaskOwner } from "@priemskiyyy/shift";
import { jobs } from "src/jobs";

export const send = async (
  draft: { id: string; chat: string; text: string },
  owner: TaskOwner,
) => {
  const queued = await jobs.task("sendMessage").enqueue(
    { chat: draft.chat, text: draft.text },
    {
      owner: jobs.owners.get(owner),
      request: { id: `send-${draft.id}` },
    },
  );

  if (queued.status === "rejected") {
    // Nothing was stored. `error.code` says why, and the draft is still the user's.
    return { status: "not-sent", code: queued.error.code } satisfies object;
  }

  if (queued.status === "unknown") {
    // It may be stored. The same id and the same arguments find it, and never make a second one.
    return { status: "ask-again" } satisfies object;
  }

  return { status: "queued", job: queued.job.id } satisfies object;
};
```

- `accepted` says that the job is stored, and nothing about the server.
- After `unknown`, enqueue again with the same `request.id` and exactly the same arguments. Without an id of your own it is in `queued.request`.
- `timing.expires.at` and `timing.notBefore` are moments in epoch milliseconds. `timing.delay` is a duration such as `"5s"`.
- `dedupe: { key, mode }` joins a job that waits with the same input. It is not an idempotency key for the server.

### Handlers

| To say                                  | Do                                                        |
| --------------------------------------- | --------------------------------------------------------- |
| it is done                              | return the output, or nothing                             |
| try again                               | throw anything, or `RetryableJobError(message, duration)` |
| never try again                         | throw `PermanentJobError`                                 |
| go on in another slice                  | `return context.yield()`                                  |
| wait for something, which is no failure | `return context.defer({ reason, until })`                 |

- An opportunity lasts 20 seconds and can be shorter. Longer work saves its place and yields, or the job is quarantined once three runs had a whole one and saved nothing:

```ts
import { z } from "zod";
import { task } from "@priemskiyyy/shift";

declare const loadPage: (
  page: number,
  signal: AbortSignal,
) => Promise<{ isLast: boolean }>;

export const syncPages = task({
  checkpoint: z.object({ page: z.number() }),
  retry: { maxRetries: 5 },
  run: async (_input, context) => {
    let page = context.checkpoint?.page ?? 0;

    while (!context.shouldYield()) {
      const { isLast } = await loadPage(page, context.signal);

      if (isLast) {
        return;
      }

      page += 1;
      await context.saveCheckpoint({ page });
    }

    return context.yield();
  },
});
```

- A lease protects the queue and not your server. After a crash the handler runs again although its request arrived, which only the server can notice, by `context.effect.key`. Several calls in one handler each take `context.effect.derive(["step", 1])`.
- Pass `context.signal` to every request. It aborts when the app leaves the foreground, at the timeout, at a cancellation and when the owner signs out.
- Never let a handler that a wake may run wait for a timer, and keep it short. On some Android phones no timer fires while the app is hidden: not your `setTimeout`, and not the `timeout` of the task. The wake then hangs until Android ends it. Wait for native calls such as `fetch`.

### Accounts

- A generation is one signed-in session. Make its id once at sign-in, store it with the session, and pass the same one after a restart. Never take the time or a new random id at each launch, because `activate` then rejects with `OWNER_CONFLICT`.
- `owners.activate({ key, generation })` at sign-in and at every launch, `owner.revoke()` at sign-out, before the credentials go. Revoked jobs never run, also when the same person signs in again.
- In the handler take the account from `context.owner`, never from whoever is signed in now.
- Locked credentials are no sign-out: `return context.defer({ reason: "credentials-locked" })`.

### Read a job

```ts
import { jobs } from "src/jobs";

export const watch = (id: string, show: (text: string) => void) => {
  const job = jobs.task("sendMessage").job(id);

  return job.subscribe(() => {
    const seen = job.get();

    if (seen.status === "ready") {
      show(seen.value.state);
    }
  });
};
```

`failed` and `quarantined` are not the same. A failed job is over. A quarantined one waits for you, counts toward `limits.capacity`, and `job.cancel()` clears it. When a job does not run, read `(await job.explain()).blockers`.

### Test without sleeping

```ts
import { expect, test } from "vitest";
import { Shift, task } from "@priemskiyyy/shift";
import {
  accepted,
  createMockQueue,
  createMockRuntime,
} from "@priemskiyyy/shift/mock";

test("a message that failed is sent again with the same key", async () => {
  const runtime = createMockRuntime();
  const keys: string[] = [];

  const jobs = new Shift({
    namespace: "retry",
    runtime,
    queue: createMockQueue(),
    tasks: {
      send: task({
        retry: { maxRetries: 1 },
        run: (_input, context) => {
          keys.push(context.effect.key);

          if (keys.length === 1) {
            throw new Error("offline");
          }
        },
      }),
    },
  });

  const job = accepted(await jobs.task("send").enqueue());

  await jobs.run();
  await runtime.advance(2500);
  await jobs.run();

  expect(await job.read()).toMatchObject({ value: { state: "succeeded" } });
  expect(new Set(keys).size).toBe(1);
  await jobs.dispose();
});
```

A restart is a second Shift over the same queue and namespace after `dispose()` of the first. Absolute times come from `runtime.now()` and never from `Date.now()`.

## Common mistakes

- **Showing `unknown` as a failure.** The message may go out, and the user sends it again. Enqueue again with the same request.
- **A task of an account without `owned: true`.** Its jobs run after the sign-out, with the credentials of whoever is signed in by then.
- **Swallowing the error in a handler.** The job has then succeeded. Log it and throw it again, because Shift stores no message of its own.
- **Changing a schema under the same version.** Jobs that wait are quarantined as `INVALID_INPUT`. Raise `version` and add the step to `migrations`.
- **Changing `retry`, `timeout` or `constraints` under the same version.** Only new jobs get them. Raise `version` with a step that returns the same `input` and `checkpoint` to move the jobs that wait.
