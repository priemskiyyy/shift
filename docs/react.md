---
description: "React hooks for Shift: ShiftProvider, useShift, useJob, useJobs, useShiftStatus and useObservable, typed through the Register interface, passive by contract, and safe under Strict Mode."
---

# React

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

The binding holds no logic. It publishes one Shift and reads the observables Shift already has. Install it with `pnpm add @priemskiyyy/shift-react`. It peers on React 19.1 or later, below 20, which is the React that React Native 0.80 ships.

## Exports

| Export                                  | What it does                                                                                                            |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `ShiftProvider`                         | Publishes one Shift to the tree. Mounting starts nothing and unmounting cancels nothing.                                |
| `useShift()`                            | The provider's Shift, typed by `Register`. Throws `ShiftError` with `INVALID_CONFIGURATION` outside a provider.         |
| `useJob(handle)`                        | The job's `Observed` snapshot, or `null` for a `null` handle.                                                           |
| `useJobs(query)`                        | A query's `Observed` page of jobs, or `null` for a `null` query.                                                        |
| `useShiftStatus()`                      | The storage status: `{ status }` of `uninitialized`, `opening`, `ready`, `error` (with the `ShiftError`) or `disposed`. |
| `useObservable(source)`                 | Any Shift observable, such as `jobs.background.status` or a devtools inspector.                                         |
| `Register`                              | The declaration-merging interface that types every export with your Shift.                                              |
| `RegisteredShift`, `ShiftProviderProps` | Types: the registered Shift, and the provider's props.                                                                  |

## Register

Augment `Register` once, next to the Shift, as in the example. Unregistered, the provider accepts only the untyped Shift, which a Shift typed by its own tasks is not assignable to, so registration cannot be forgotten. After registration, `useShift().task("drafts")` is a compile error for a name the registry lacks.

`Register` holds one Shift, which is the one `ShiftProvider` and `useShift()` publish. An application with a second Shift passes that Shift's handles straight to `useJob`, `useJobs` and `useObservable`, which take any handle and need no registration.

## Reading jobs

`useJob` and `useJobs` return the same `Observed` values as the handles. Each is `uninitialized`, `loading`, `ready`, `missing`, `error` or `disposed`: see [lifecycle](lifecycle.md#observation). A ready job's `value.payload` and `value.state` discriminate what exists, so `output` is typed only when `state` is `succeeded`.

```tsx
import { Text } from "react-native";
import { useJobs, useShift } from "@priemskiyyy/shift-react";

const RecentJobs = () => {
  const shift = useShift();
  const page = useJobs(shift.query({ limit: 20 }));

  if (page?.status !== "ready") {
    return <Text>Loading</Text>;
  }

  return <Text>{page.value.items.length} jobs</Text>;
};
```

Calling `shift.query(...)`, `shift.task(name)` and `.job(id)` while rendering is safe. Shift returns the same handle for the same arguments, so a render never resubscribes. To change a query's filters, ask for another query handle. Page with `after: page.value.next`.

## Other observables

`jobs.background.status`, `jobs.status` and a [devtools](devtools.md) inspector all expose `get` and `subscribe`. `useObservable` reads any of them, so a scheduling panel needs no hook of its own.

```tsx
import { Text } from "react-native";
import { useObservable, useShift } from "@priemskiyyy/shift-react";

const BackgroundState = () => {
  const background = useObservable(useShift().background.status);

  return <Text>{background.status}</Text>;
};
```

## Passive by contract

Observing starts, holds and cancels nothing. A job runs whether or not a component watches it, and unmounting a component never cancels it.

| Does the hook...                    | Answer                                                                                       |
| ----------------------------------- | -------------------------------------------------------------------------------------------- |
| Start or request execution?         | No. Call `jobs.start()` or `jobs.run()` from the code that owns the Shift.                   |
| Open storage?                       | `useJob` and `useJobs` do, because reading a snapshot needs it. `useShiftStatus` never does. |
| Define or enable native scheduling? | No.                                                                                          |
| Dispose the Shift on unmount?       | No. Whoever constructed it disposes it.                                                      |

While subscribed and the application is active, handles poll the queue revision every two seconds, and they stop when the last observer unsubscribes. Under Strict Mode the double subscription cleans up after itself, and replacing a handle moves the subscription to the new one.

## Server rendering

Subscriptions are never started during a server render. `useJob`, `useJobs` and `useShiftStatus` read `uninitialized` on the server and during hydration, even in a process that already loaded the handle, so the HTML holds nothing of the Shift's storage and hydration matches. `useObservable` reads whatever its observable holds, so give it one that is empty until the client subscribes.

## Testing

Render hooks in jsdom with `@testing-library/react`. Build the Shift from `createMockRuntime()` and `createMockQueue()` as in [testing](testing.md), wrap the hook in a `ShiftProvider`, and assert that mounting runs no handler. Call `await runtime.flush()` inside `act` to let a read settle, and `jobs.dispose()` at the end.
