# @priemskiyyy/shift-react

Passive React and React Native hooks for Shift: a provider that publishes one Shift, and hooks over the observables it already has.

## Install

```sh
pnpm add @priemskiyyy/shift @priemskiyyy/shift-react
```

It peers on React 19.1 or later, below 20, and on `@priemskiyyy/shift` 0.1. React 19.1 is the version React Native 0.80 ships.

## Use it

```tsx
import { useState } from "react";
import { Pressable, Text } from "react-native";
import { z } from "zod";
import { Shift, task } from "@priemskiyyy/shift";
import { createMockQueue, createMockRuntime } from "@priemskiyyy/shift/mock";
import { ShiftProvider, useJob, useShift } from "@priemskiyyy/shift-react";

export const jobs = new Shift({
  namespace: "react",
  runtime: createMockRuntime(),
  queue: createMockQueue(),
  tasks: {
    send: task({ input: z.object({ text: z.string() }), run: () => {} }),
  },
});

declare module "@priemskiyyy/shift-react" {
  interface Register {
    shift: typeof jobs;
  }
}

const SendButton = () => {
  const shift = useShift();
  const [jobId, setJobId] = useState<string | null>(null);
  const job = useJob(jobId === null ? null : shift.task("send").job(jobId));

  const handleSendPress = async () => {
    const queued = await shift.task("send").enqueue({ text: "hi" });

    if (queued.status === "accepted") {
      setJobId(queued.job.id);
    }
  };

  return (
    <Pressable onPress={handleSendPress}>
      <Text>{job?.status === "ready" ? job.value.state : "Send"}</Text>
    </Pressable>
  );
};

export const Application = () => (
  <ShiftProvider shift={jobs}>
    <SendButton />
  </ShiftProvider>
);
```

## API

| Export                                  | What it does                                                                                                            |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `ShiftProvider`                         | Publishes one Shift. Mounting starts nothing and unmounting cancels nothing.                                            |
| `useShift()`                            | The provider's Shift, typed by `Register`. Throws `INVALID_CONFIGURATION` outside a provider.                           |
| `useJob(handle)`                        | The job's `Observed` snapshot, or `null` for a `null` handle.                                                           |
| `useJobs(query)`                        | A query's `Observed` page of jobs, or `null` for a `null` query.                                                        |
| `useShiftStatus()`                      | The storage status: `{ status }` of `uninitialized`, `opening`, `ready`, `error` (with the `ShiftError`) or `disposed`. |
| `useObservable(source)`                 | Any Shift observable, such as `jobs.background.status` or a devtools inspector.                                         |
| `Register`                              | Declaration-merging interface. Augment it once with `shift: typeof jobs`.                                               |
| `RegisteredShift`, `ShiftProviderProps` | Types: the registered Shift, and the provider's props.                                                                  |

## Guarantees

- **Hooks observe and never start work.** A job runs, or does not, whether or not a component watches it. Call `jobs.start()` or `jobs.run()` from the code that owns the Shift, which also disposes it.
- **`useJob` and `useJobs` open storage** on their first subscription, because a snapshot has to be read. `useShiftStatus` never does.
- **Registration is required for typing.** Unregistered, the provider accepts only the untyped Shift, so a typed Shift is a compile error until `Register` is augmented.
- **Subscriptions follow React.** They clean up under Strict Mode and move when a handle is replaced. Handles are cached, so asking for the same task, job or query during render does not resubscribe.
- **Server renders read `uninitialized`.** Subscriptions begin on the client, so hydration matches.

This binding did not run on a phone. The core and its adapters ran on two, an iPhone 12 Pro and a Samsung Galaxy A14: see [what was seen](../../docs/verification.md#on-real-phones).

## Documentation

[React guide](../../docs/react.md), [lifecycle and observation](../../docs/lifecycle.md) and [testing](../../docs/testing.md).

## License

MIT
