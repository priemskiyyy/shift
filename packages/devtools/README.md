# @priemskiyyy/shift-devtools

A passive, payload-free inspector model for Shift: a frozen snapshot of the newest jobs, native scheduling facts and diagnostics, for a debug screen of your own.

## Install

```sh
pnpm add @priemskiyyy/shift @priemskiyyy/shift-devtools
```

It has no framework dependency and no UI. It peers on `@priemskiyyy/shift` 0.1.

## Use it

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

## Snapshot and methods

| Field         | Holds                                                                                                                 |
| ------------- | --------------------------------------------------------------------------------------------------------------------- |
| `queue`       | An `Observed` page of the newest 50 jobs, newest first, plus a `next` cursor.                                         |
| `background`  | The scheduler's last report: `unconfigured`, `uninitialized`, `ready` with desired and observed facts, or `disposed`. |
| `diagnostics` | The last 100 diagnostic events, each `{ sequence, code, at }`.                                                        |

Each job item has `id`, `task`, `state`, `payload`, `counts`, `timestamps`, `effect.outcome` and `error` (the code and category of a failed or quarantined job, or `null`).

| Method                | Does                                                              |
| --------------------- | ----------------------------------------------------------------- |
| `get()`               | The current frozen snapshot, synchronously.                       |
| `subscribe(listener)` | Calls `listener` after each change and returns an unsubscribe.    |
| `read()`              | Reads the newest page now and resolves with the updated snapshot. |
| `dispose()`           | Detaches from the Shift. It does not dispose the Shift.           |

## Guarantees

- **Passive.** The model creates no execution or scheduling demand. It reads a query handle, the scheduler's status and the diagnostics, and it never runs a handler or touches native registration.
- **Payload-free.** Items carry no input, output, checkpoint, progress, owner, error message or effect key. Task names and job ids remain, so treat the snapshot as debug data.
- **Bounded.** The queue holds 50 jobs and diagnostics hold 100 events, whatever the queue's size.
- **Attached only while observed.** The first subscriber attaches to the Shift and the last releases it. Subscribing and reading open storage, because a page has to be read.
- **`background` can be stale.** It shows the last report. It stays `uninitialized` (or `unconfigured` without a scheduler) until scheduling is enabled, refreshed or inspected, or a job is explained.
- **Listener failures are isolated.** A listener that throws does not affect the others.

The devtools did not run on a phone. The core and the scheduler that they report on ran on two, an iPhone 12 Pro and a Samsung Galaxy A14: see [what was seen](../../docs/verification.md#on-real-phones). Nothing is promised about how often a system wakes an app.

## Documentation

[Devtools guide](../../docs/devtools.md), [diagnostic codes](../../docs/errors.md#diagnostic-codes) and [testing](../../docs/testing.md).

## License

MIT
