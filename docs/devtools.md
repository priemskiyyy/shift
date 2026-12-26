---
description: "A passive, payload-free inspector model for Shift: a frozen snapshot of the newest jobs, native scheduling facts and diagnostics, for a debug screen of your own."
---

# Devtools

<!-- snippet: fragment -->

```tsx
import { useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { devtools } from "@priemskiyyy/shift-devtools";
import { jobs } from "./jobs";

const inspector = devtools(jobs);

export const JobsDebugScreen = () => {
  const snapshot = useSyncExternalStore(inspector.subscribe, inspector.get);

  if (snapshot.queue.status !== "ready") {
    return <Text>{snapshot.queue.status}</Text>;
  }

  return (
    <View>
      {snapshot.queue.value.items.map((job) => (
        <Text key={job.id}>
          {job.task.id}: {job.state}
        </Text>
      ))}
    </View>
  );
};
```

`@priemskiyyy/shift-devtools` is a data model, not a panel. `devtools(jobs)` returns an object you render however you like. It has no framework dependency, no styling and no controls that change anything.

```sh
pnpm add @priemskiyyy/shift-devtools
```

## The snapshot

`inspector.get()` returns a frozen `DevtoolsSnapshot`:

| Field         | Holds                                                                                                                                          |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `queue`       | An `Observed` page: `uninitialized`, `loading`, `ready` with `{ items, next }`, `missing`, `error` or `disposed`.                              |
| `background`  | The scheduler's last report: `unconfigured`, `uninitialized`, or `ready` with the desired intent and the observed native facts, or `disposed`. |
| `diagnostics` | The last 100 diagnostic events, each `{ sequence, code, at }`.                                                                                 |

`queue.value.items` are the newest 50 jobs, newest first. Each item has `id`, `task` (`id` and `version`), `state`, `payload`, `counts`, `timestamps`, `effect.outcome` and `error` (the code and category of a failed or quarantined job, or `null`). It has no input, output or checkpoint, no progress, no owner, no error message and no effect key, so the model cannot leak what a task stores. A job whose payload was pruned still reports its `error`. A queue error in the snapshot is a copy of the `ShiftError` without its `cause`, because a driver error can carry SQL text or file paths. Task names and job ids are still yours and the runtime's, so treat the snapshot as debug data, not as a public log.

With a scheduler adapter, `background` stays `uninitialized` until something enables, refreshes or inspects scheduling, or until a job is explained. Without one it is `unconfigured` throughout. The model reads the scheduler's last report and never asks the native layer itself.

## Methods

| Method                | Does                                                                                                                                                                     |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `get()`               | The current snapshot, synchronously. It is frozen from the start and keeps its identity until something changes, including across an unsubscribe and a new subscription. |
| `subscribe(listener)` | Calls `listener` after each change and returns an unsubscribe. The first subscriber attaches to the Shift, and the last one detaches.                                    |
| `read()`              | Reads the newest page now and resolves with the updated snapshot.                                                                                                        |
| `dispose()`           | Detaches from the Shift and drops listeners. It does not dispose the Shift.                                                                                              |

## Passive by contract

The model creates no execution or scheduling demand. It reads a query handle, the scheduler's status and the diagnostics, all of which observe committed state. Subscribing and reading open storage, because a page has to be read, but they never run a handler, request a foreground pass or touch native registration. Disposing the Shift shows up as `disposed` in the snapshot.

A listener that throws does not affect the others.

## Testing

Build the Shift from the mocks in [testing](testing.md), create the inspector and assert on `get()` after `await inspector.read()`. A job that was only enqueued appears as `queued`, with `effect.outcome` `not-started`, and its handler has not been called.
