---
description: "Scope jobs to an account with owner generations, pause or revoke them at logout, bind a queue to one installation after a restore, and keep credentials and authorization where they belong."
---

# Ownership and application boundaries

```ts
import { z } from "zod";
import { Shift, task } from "@priemskiyyy/shift";
import { createMockQueue, createMockRuntime } from "@priemskiyyy/shift/mock";

const jobs = new Shift({
  namespace: "ownership",
  runtime: createMockRuntime(),
  queue: createMockQueue(),
  tasks: {
    syncAccount: task({
      input: z.object({ cursor: z.string() }),
      owned: true,
      run: ({ cursor }, context) => {
        // The account this job belongs to, and the session it was enqueued under.
        console.log(context.owner.key, context.owner.generation, cursor);
      },
    }),
  },
});

const owner = await jobs.owners.activate({
  key: ["account", "ada"],
  generation: "session-1",
});

await jobs.task("syncAccount").enqueue({ cursor: "start" }, { owner });

// At logout:
await owner.revoke();
```

An owner key identifies an account or workspace. A generation identifies one application-controlled session lifetime. Store the generation with the session. Never derive it from the clock each time a task starts.

## Owned tasks

A task that declares `owned: true` is owner-scoped. `enqueue()` requires an owner handle, at compile time and again at admission, and the job takes its key and generation from that handle. The input does not repeat the account, so the two can never disagree. A missing owner is `rejected` with `OWNER_CONFLICT`, and so is passing an owner to a task that is not owned, or enqueueing under an owner that is paused or was never activated. A revoked owner is `rejected` with `OWNER_REVOKED`. A job is bound to the generation it was enqueued under, and request ids and deduplication are scoped to it.

The handler reads the owner as `context.owner`, typed `{ key, generation }`, where `key` holds the parts you gave to `owners.activate`. An unowned task has no `context.owner`, and the type system says so. A stored job never gains an owner: if you declare `owned: true` on a task that already has queued jobs, those jobs are quarantined with `OWNER_REQUIRED` instead of running without one. Cancel them and enqueue the work again with an owner handle.

### One shape everywhere

An owner is always `{ key: Array<string | number | boolean | null>, generation: string }`. The same pair appears in `owners.activate` and `owners.get`, in the handle's `owner.key` and `owner.generation`, in `context.owner`, in `JobView.owner` and in `jobs.query({ owner })`. `query` also accepts the owner handle itself, which has the same two fields. Shift encodes the key for storage and never shows the encoded form.

## Generations

| Call                                   | Effect                                                                                                                                                                                     |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `owners.activate({ key, generation })` | Creates and activates the generation, or does nothing while it is active. Another current generation of the key must be revoked first, and a paused generation is resumed with `resume()`. |
| `owners.get({ key, generation })`      | A passive handle for an existing generation, with `key` given as parts like `["account", id]`. It activates nothing.                                                                       |
| `owner.pause()`                        | Stops admission, including `enqueue()` for the generation, and fences running executions.                                                                                                  |
| `owner.resume()`                       | Admits work again under a new owner revision. It never restores an old execution's authority.                                                                                              |
| `owner.revoke()`                       | Irreversible for that generation. Running executions are fenced, and jobs of the generation become `cancelled` with `owner-revoked` when an opportunity next reaches them.                 |

`pause`, `resume` and `revoke` reject with `OWNER_CONFLICT` for a generation that does not exist, and `activate` rejects with it when another generation of the key is current or this one is paused. `activate`, `pause` and `resume` reject with `OWNER_REVOKED` for a revoked generation, while `revoke` on a revoked generation resolves. A revoked generation cannot be reactivated, and `enqueue()` for it is `rejected` with `OWNER_REVOKED`.

A pass does not look at the jobs of a paused generation at all, so a large backlog of somebody who is paused costs the others nothing. Such a job stays as it is until `resume()` or `revoke()`: one whose `expires` passed meanwhile becomes `expired` when an opportunity reaches it after that.

Every write an execution makes is checked against the owner's state and revision in the same transaction as the lease. After a pause, a revoke or a resume, a running handler's checkpoints are refused. Its settlement is converted instead of recorded: the job is requeued when the owner was paused or resumed, and cancelled when the owner was revoked. A handler in another process learns of the change at its next heartbeat or `assertCurrent()`, and one in the same instance through its `signal`.

An owner handle observes like a job handle: `get()`, `read()` and `subscribe()` with an `Observed` `OwnerView`: the `key` parts and `generation` you gave it, its `state`, `revision` and `timestamps`.

## Login and logout

A queue owner does not authenticate anyone. A durable application coordinator should record logout intent, revoke the queue owner, invalidate credentials, then finish its own record, and resume that protocol after a crash. Shift cannot make a remote auth service, a settings database and its queue one transaction.

Inside a task, resolve credentials for the captured owner generation, which is `context.owner`. Apply backend authorization to every remote request. Changing the selected account in the UI is not proof that a task for the previous account may write into the new account's cache.

Locked credential storage is a blocker, not a sign-out. Return `context.defer({ reason: "credentials-locked" })`. A headless task must not prompt for biometrics or depend on a mounted screen.

## Restored databases

A database restored onto another device carries jobs that were queued for a different installation. To refuse them until the application decides, pass an `installation`, which requires a binding. `identity: null` means this runtime has not yet proved which installation it is:

<!-- snippet: fragment -->

```ts
const restricted = new Shift({
  namespace: "ownership-installation",
  runtime: createMockRuntime(),
  queue: createMockQueue(),
  installation: { identity: null },
  tasks: {},
});

await restricted.installation.verify({ identity: "installation-7f3a" });
```

With `identity: null`, jobs are not claimed until `verify` succeeds in this runtime, and `explain()` reports `{ kind: "installation", reason: "unverified" }`. A string `identity` is stored when the namespace is created and presented as this runtime's identity at once, so claims proceed on a fresh install, while a restored database that stores a different identity stays blocked. A namespace that was created with `null` and never verified stores no identity, and a string passed to it later does not count as proof either: such a file may come from another device, so nothing is claimed until `verify` succeeds once. The first verified identity is persisted, and a different one rejects with `INVALID_CONFIGURATION`. Compare against an installation identity you stored independently of the queue, for example in a keychain. A binding read only from the restored queue is not proof, and Shift does not treat it as one: a runtime that never verified its own identity claims nothing. Decide separately how to export, cancel or migrate restored work after a mismatch.

Without `installation`, normal work is permitted, and owner and backend authorization still apply. Whether a binding is required is part of the namespace's stored configuration: see [storage](storage.md#namespaces-and-limits).

## Application boundaries

- A database write of your own and a later `enqueue()` are two commits. Repair the gap with a durable application record. Shift has no transactional outbox and does not claim atomicity across databases.
- Settings that drive `background.enable()` and `disable()` are yours. The persisted scheduling intent, not the settings screen, governs headless admission.
- To replay a business operation deliberately, enqueue a new job with an explicit `request.id` and the original `effect.key`. Use a new effect key only for a genuinely new operation. Review jobs whose `effect.outcome` is `unknown` first. A quarantined job is never retried automatically.
