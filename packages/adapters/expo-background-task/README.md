# @priemskiyyy/shift-expo-background-task

Expo BackgroundTask for Shift, over the `expo-background-task` and `expo-task-manager` modules your app already has. It installs one namespace-owned task in TaskManager and observes its registration.

## Installation

```sh
pnpm add @priemskiyyy/shift @priemskiyyy/shift-expo-background-task expo-background-task expo-task-manager
```

It peers on `expo-background-task` 57, on `expo-task-manager` 57.0.23 or later within 57, and on `@priemskiyyy/shift` 0.1. In earlier versions of `expo-task-manager` JavaScript timers stand still during an Android wake on React Native 0.86, and Shift's budget is a timer (read in the source, not run on a device). Add `expo-background-task` to the plugins of your Expo config and rebuild. Use a development or production-like build, never Expo Go.

## Create a scheduler

<!-- snippet: fragment -->

```ts
import { Platform } from "react-native";
import * as BackgroundTask from "expo-background-task";
import * as TaskManager from "expo-task-manager";
import { Shift } from "@priemskiyyy/shift";
import { expoBackgroundTask } from "@priemskiyyy/shift-expo-background-task";

export const jobs = new Shift({
  namespace: "app-v1",
  runtime,
  queue,
  tasks: {},
  scheduler: expoBackgroundTask({
    sdk: BackgroundTask,
    taskManager: TaskManager,
    registration: { id: "app.example.shift" },
    platform: Platform.OS,
  }),
});

jobs.background.define(); // at module scope, in the entry module
```

Then `await jobs.background.enable()` from a user setting, and `await jobs.background.refresh()` on startup. `runtime` and `queue` come from the [Expo setup](../../../docs/expo.md#the-backgroundtask-scheduler). See also [lifecycle](../../../docs/lifecycle.md#native-scheduling).

## Options

| Option            | Type                        | Description                                                                      |
| ----------------- | --------------------------- | -------------------------------------------------------------------------------- |
| `sdk`             | `ExpoBackgroundTaskLike`    | The `expo-background-task` module                                                |
| `taskManager`     | `ExpoTaskManagerLike`       | The `expo-task-manager` module                                                   |
| `registration.id` | `string`                    | A stable native task name of 1 to 200 characters                                 |
| `platform`        | `"ios" \| "android" \| ...` | Pass `Platform.OS`. Only `"ios"` installs an expiration listener                 |
| `interval`        | `Duration`                  | Minimum interval, at least 15 minutes (the default), rounded up to whole minutes |

An invalid value throws `INVALID_CONFIGURATION`.

## Behavior

- **Defining delivers nothing.** `define()` installs the callback and registers no schedule. Registration follows durable intent after `enable()` or `refresh()`, and the adapter reads the registration back afterwards.
- **It touches only its own task.** It unregisters and re-registers its own name when the saved interval differs, and never unregisters every TaskManager task. A name owned by another definition, or a second live host, is refused.
- **Delivery time is the operating system's.** Expo shares one worker and treats the interval as a hint. A debug trigger proves the transport only, and a window with no callback is not a failure of the adapter. On iOS the wait begins again at every launch, so an app that is opened more often than the interval may never be woken (read in the source, not run on a device).
- **The 20 second budget is soft.** Storage gets five seconds to open. On iOS the adapter installs Expo's expiration listener, but the pinned SDK (57.0.21) never delivers that event, so the observation always reports `expiration: "soft-only"`. The lease recovers a job that was cut off.
- **The result reflects infrastructure, not handler outcomes.** A callback returns success when the opportunity was serviced, even if handlers failed durably. It returns failure for an infrastructure failure, for storage that did not open in time, or for an OS error event.

## Tests

The adapter runs against an in-process fake of the two modules that records every registration, and a contract file type-checks the real SDK against `ExpoBackgroundTaskLike` and `ExpoTaskManagerLike`. The journals of 28 December 2026 hold eight wakes that Android began by itself on a Samsung Galaxy A14, and two that iOS began on an iPhone 12 Pro: see [verification](../../../docs/verification.md#on-real-phones).

## License

MIT
