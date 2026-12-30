# @priemskiyyy/shift-expo-background-task

Expo BackgroundTask for Shift, over the `expo-background-task` and `expo-task-manager` modules your app already has. It installs one namespace-owned task in TaskManager and observes its registration.

## Installation

```sh
pnpm add @priemskiyyy/shift @priemskiyyy/shift-expo-background-task expo-background-task expo-task-manager
```

It peers on the two modules of Expo SDK 57 or 58, and on `@priemskiyyy/shift` 0.1. Of SDK 57 it needs `expo-task-manager` 57.0.23 or later, and of SDK 58 `expo-task-manager` 58.0.14 and `expo-background-task` 58.0.16 or later. In earlier versions of `expo-task-manager` JavaScript timers stand still during an Android wake, and Shift's budget is a timer. Earlier versions of `expo-background-task` 58 crash at launch in an Android release build with R8, and drop the expiration of iOS. This is read in the sources and in Expo's changelog, not run on a device. Add `expo-background-task` to the plugins of your Expo config and rebuild. Use a development or production-like build, never Expo Go.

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
- **The 20 second budget is soft.** Storage gets five seconds to open. A handler that outlasts the budget has its signal aborted.
- **iOS may end a wake earlier, and with Expo SDK 58 Shift hears it.** The signal of the running handler is aborted, the interruption is stored, and then the callback ends, after two seconds at the latest. The job is queued again, and this counts as no failure. A handler that ignores its signal keeps its slot, so its job does not start a second time beside it.
- **iOS may be faster than the storage.** Expo tells iOS that the wake is over in the same moment as it tells JavaScript, so the process can be stopped before the interruption is stored. Then the lease recovers the job after a minute. With Expo SDK 57 it is always so, because that SDK drops the event.
- **The observation says which of the two it is.** `expiration` is `"native"` on iOS with Expo SDK 58, and `"soft-only"` everywhere else. The modules of both SDKs look the same to JavaScript, so the adapter asks for the version of Expo's native core (`expo.expoModulesCoreVersion`). Without one it says `"soft-only"`.
- **The result reflects infrastructure, not handler outcomes.** A callback returns success when the opportunity was serviced, even if handlers failed durably. It returns failure for an infrastructure failure, for storage that did not open in time, or for an OS error event.

## Tests

The adapter runs against an in-process fake of the two modules, once as in Expo SDK 57 and once as in 58, that records every registration, and a contract file type-checks the real SDK against `ExpoBackgroundTaskLike` and `ExpoTaskManagerLike`. The journals of 28 December 2026 hold eight wakes that Android began by itself on a Samsung Galaxy A14, and two that iOS began on an iPhone 12 Pro: see [verification](../../../docs/verification.md#on-real-phones).

## License

MIT
