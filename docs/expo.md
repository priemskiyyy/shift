---
description: "Wire Shift into an Expo app: the module-scope entry, Expo SQLite or op-sqlite storage, the BackgroundTask scheduler, NetInfo evidence, config plugins and the plain limits of native delivery."
---

# Expo setup

```ts
import { AppState, Platform } from "react-native";
import * as Crypto from "expo-crypto";
import * as SQLite from "expo-sqlite";
import * as BackgroundTask from "expo-background-task";
import * as TaskManager from "expo-task-manager";
import NetInfo from "@react-native-community/netinfo";
import { Reach } from "@priemskiyyy/reach";
import { netInfo } from "@priemskiyyy/reach-netinfo";
import { Shift, task } from "@priemskiyyy/shift";
import { reactNativeRuntime } from "@priemskiyyy/shift-react-native";
import { expoSqlite } from "@priemskiyyy/shift-expo-sqlite";
import { expoBackgroundTask } from "@priemskiyyy/shift-expo-background-task";

export const jobs = new Shift({
  namespace: "workspace-v1",
  runtime: reactNativeRuntime({
    appState: AppState,
    randomUUID: Crypto.randomUUID,
  }),
  queue: expoSqlite({ sdk: SQLite, database: { name: "shift.db" } }),
  scheduler: expoBackgroundTask({
    sdk: BackgroundTask,
    taskManager: TaskManager,
    registration: { id: "app.example.shift.workspace" },
    platform: Platform.OS,
    interval: "15m",
  }),
  // The link state is the evidence a native wake can use: see "Network evidence" below.
  network: new Reach({
    adapter: netInfo({
      sdk: NetInfo,
      platform: Platform.OS,
      internet: "ignore",
    }),
  }),
  tasks: { sync: task({ constraints: { network: "online" }, run: () => {} }) },
});

jobs.background.define();
```

Install Shift's packages next to the SDK versions pinned in `compatibility.json`: Expo 57.0.23, React Native 0.86.3, `expo-sqlite` 57.0.3, `expo-background-task` 57.0.21, `expo-task-manager` 57.0.23, NetInfo 12.0.1. Each adapter declares the matching SDK range as a peer dependency. On Expo SDK 58 you can use `@priemskiyyy/shift-react-native` and `@priemskiyyy/shift-expo-sqlite` from 0.1.1. The first start on 58 converts the database to WAL, and an app on 57 refuses it afterwards. `@priemskiyyy/shift-expo-background-task` takes SDK 58 from 0.1.1. Use a development build or a production-like device build. Expo Go is not the acceptance environment for background execution.

## The entry module

Keep the module above free of screens, navigation and UI-only auth hooks, and import it from the application's entry point before registering the root component or loading `expo-router/entry`. A native callback launches the JavaScript bundle, so TaskManager must learn the task name and the registry must be rebuilt at module scope. On Android the bundle runs headless, without a mounted view. iOS launches the whole app and React may mount, so the module must not assume either case.

`define()` alone neither opens SQLite nor registers a schedule. When the application owner is ready:

<!-- snippet: fragment -->

```ts
await jobs.ready();
await jobs.background.refresh();
await jobs.start();
```

Enable background intent through an explicit application setting with `await jobs.background.enable()`. See [lifecycle](lifecycle.md#native-scheduling).

## Config plugins

Add `expo-background-task` and `expo-sqlite` to the plugins of your Expo config, then rebuild the native project. The pinned `expo-background-task` plugin writes `processing` into `UIBackgroundModes` and `com.expo.modules.backgroundtask.processing` into `BGTaskSchedulerPermittedIdentifiers` in `Info.plist`. Check both in a rebuilt binary.

## Storage

`expoSqlite` opens a new dedicated connection (`useNewConnection: true`) for every session through the `sdk` you pass. The pinned `expo-sqlite` vendors SQLite 3.50.3, which predates the WAL reset fix, so the engine runs in DELETE journal mode there. To get WAL on a device, use `@priemskiyyy/shift-op-sqlite`, whose pinned SDK vendors 3.53.4:

```ts
import * as OPSQLite from "@op-engineering/op-sqlite";
import { opSqlite } from "@priemskiyyy/shift-op-sqlite";

export const queue = opSqlite({
  sdk: OPSQLite,
  database: { name: "shift.db" },
});
```

Pass `queue` to `new Shift` in place of `expoSqlite(...)`. Both adapters are described in [storage](storage.md#choosing-a-sqlite-adapter), and both pick their journal from the SQLite they load. Confirm the engine a device really loaded from `jobs.storage.facts`.

## The BackgroundTask scheduler

`expoBackgroundTask` installs one namespace-owned trampoline in TaskManager. Its options:

| Option               | Meaning                                                                                           |
| -------------------- | ------------------------------------------------------------------------------------------------- |
| `sdk`, `taskManager` | The `expo-background-task` and `expo-task-manager` modules, passed structurally.                  |
| `registration`       | `{ id }`, a stable native task name of 1 to 200 characters.                                       |
| `platform`           | Pass `Platform.OS`. Only `"ios"` installs the native expiration listener.                         |
| `interval`           | Minimum interval, at least 15 minutes and the default. It is a hint, rounded up to whole minutes. |

An invalid value throws `INVALID_CONFIGURATION`, and so does reusing a registration name that another definition owns or that another live Shift hosts. Expo shares one worker across tasks, so intervals are inexact and other registrations can affect when a callback arrives. The adapter inspects registration after it writes. It unregisters and re-registers only its own task, and only when the saved interval differs. It never unregisters every task.

Every callback has a soft budget of 20 seconds, and storage gets five seconds to open. On iOS the adapter also installs Expo's expiration listener when the SDK has one, and emits `NATIVE_EXPIRATION_UNAVAILABLE` if installing it fails.

What happens when iOS ends a wake early depends on the Expo SDK:

| Expo SDK | `expiration` on iOS | A job that is running then                                                                                              |
| -------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| 58       | `"native"`          | Its signal is aborted, and it is queued again as soon as that is stored. The callback ends after that.                  |
| 57       | `"soft-only"`       | It hears nothing, because Expo drops the event. The soft budget ends it, or its 60 second lease if the process is gone. |

Also with SDK 58 the lease stays the last resort. Expo tells iOS that the wake is over in the same moment as it tells JavaScript, so iOS can stop the process before the interruption is stored. A handler that ignores its signal goes on until the process stops. It keeps its slot, so its job does not start a second time beside it. On Android `expiration` is always `"soft-only"`. The two SDKs look the same to JavaScript, so the adapter asks for the version of Expo's native core, and says `"soft-only"` when there is none. On an iPhone 12 Pro all [seven wakes that were ended early](verification.md#on-real-phones) stored their interruptions first, within 20 milliseconds.

A callback returns Expo's success result when the opportunity was serviced, including when handlers failed in ways that were durably recorded. It returns the failure result for an infrastructure failure, for storage that did not open in time, for an error event from the OS (also emitting `NATIVE_EVENT_FAILED`), and when servicing throws (also emitting `NATIVE_SERVICE_FAILED`). An opportunity that ran out of time is a success, also when it was a storage read that never answered. The operating system hears of neither: Expo completes its task in the same way for both results on iOS and on Android (read in the source of 57.0.21, not run on a device).

The adapter needs `expo-task-manager` 57.0.23 or later, and 58.0.14 or later on Expo SDK 58. In earlier versions JavaScript timers stand still during an Android wake, and Shift's budget, heartbeat and pauses are timers. On SDK 58 it also needs `expo-background-task` 58.0.16 or later, because an Android release build with R8 crashes at launch before it (read in the sources and in Expo's changelog, not run on a device).

On some Android phones timers stop also with those versions, once the app was open and is hidden. React Native fires them from the frames of the screen, and a Samsung Galaxy A14 with Android 15 ended those about five seconds after the app was hidden, on Expo SDK 57 and on 58. A process that a wake started, without a screen, kept its frames, and so did Google's emulator with Android 16. Shift goes on from job to job without a timer, and compares the clock with its budget between them. What is still a timer does not fire in such a wake: a `setTimeout` of your handler, the soft budget and a task's `timeout` while a handler runs, and the heartbeat that renews its lease. So keep a handler that a wake may run short, and let it wait for native calls such as `fetch` and not for a timer. One that waits for a timer holds the wake until Android ends it. On that phone this took 30 minutes.

On iOS the wait for a wake begins again at every launch. Expo restores its saved tasks when the app starts, and the first of them replaces the pending request with a new one that may not begin before a whole interval has passed. An app that is opened more often than its `interval` may therefore never be woken, so let `start()` do the work at launch and keep the interval short. Android keeps a wake that is already planned. This is read from the sources of `expo-task-manager` 57.0.23 and `expo-background-task` 57.0.21, not run on a device.

A debug trigger such as `triggerTaskWorkerForTestingAsync` proves the transport only. Force-quit, process eviction, a background transition and a reboot are separate cases, and a naturally delivered wake is separate evidence again. A test window with no callback is a valid outcome to record. It is not a frequency guarantee in either direction. On Android two commands mislead, as seen on a Samsung Galaxy A14 with Android 15. `adb shell cmd jobscheduler run -f` starts a killed app before its interval is over, but no worker, so no callback runs. After `adb shell am force-stop` the wake is cancelled until somebody opens the app. See [Expo's BackgroundTask documentation](https://docs.expo.dev/versions/latest/sdk/background-task/).

## Network evidence

```sh
npx expo install @react-native-community/netinfo
pnpm add @priemskiyyy/reach @priemskiyyy/reach-netinfo
```

`network` takes a `Reach` from [`@priemskiyyy/reach`](https://priemskiyyy.github.io/reach/): the one that your application has already, or one for Shift alone. Shift starts it by itself, for each opportunity with a gated job and for as long as `start()` is in effect. So a wake reads the network before any component is mounted, and also when your application never called `start()` on the Reach. Shift releases what it started and never disposes the Reach. Without TypeScript, the object with `read` and `subscribe` of 0.1.0-rc.1 is taken without an error, and a job that needs the network then never runs.

| Reach says                                                  | A task that needs `online` | A task that needs `unmetered` |
| ----------------------------------------------------------- | -------------------------- | ----------------------------- |
| `connected`, and the internet is `online`                   | runs                       | runs if `metered` is `false`  |
| `connected`, on a source that does not look at the internet | runs                       | runs if `metered` is `false`  |
| `connected`, and the internet is `unknown` or `offline`     | waits                      | waits                         |
| `disconnected`, or a connection that is `unknown`           | waits                      | waits                         |

Pass `internet: "ignore"` to `netInfo` if network-gated jobs must run from a native wake. A cold iOS wake has no reachability verdict yet, because NetInfo falls back to a JavaScript probe there, so with the default `"reported"` the internet is `unknown` and the jobs stay queued until the app is in the foreground. The operating system only wakes the app with a connection, so the link state is the evidence that a wake can use. If your application's own Reach has to report the internet, give Shift a second one over the same NetInfo.

What `metered` says depends on the platform. Android asks the system whether the active network is metered. NetInfo on iOS knows only that a link is cellular, so a Personal Hotspot, a metered Wi-Fi network and Low Data Mode would all look free. Reach therefore says `null` there, and a task with `constraints: { network: "unmetered" }` stays queued on iOS. If "not cellular" is enough for your app, say so yourself: Shift takes any object of the shape `ReachLike`, so a wrapper can change one fact.

```ts
import type { Reach } from "@priemskiyyy/reach";
import type { NetInfoLike } from "@priemskiyyy/reach-netinfo";
import type { ReachLike } from "@priemskiyyy/shift";

export const unmeteredOnWifi = (reach: Reach<NetInfoLike>): ReachLike => ({
  start: reach.start,
  refresh: reach.refresh,
  state: {
    subscribe: reach.state.subscribe,
    get: () => {
      const state = reach.state.get();

      if (state.connection.type !== "wifi") {
        return state;
      }

      return { ...state, cost: { metered: false } };
    },
  },
});
```

`reach-netinfo` maps iOS and Android only. On the web pass `browser()` from `@priemskiyyy/reach-browser`, which has no metering either. `reach-expo-network` has no `internet: "ignore"`: on iOS it never says that the internet is `online`, so gated jobs wait there unless you wrap it in the same way.

Reach says what NetInfo last reported, so evidence can be old when a change was not reported, for example while the phone slept (read in the source of NetInfo 12.0.1). A gated handler still has to expect a request that fails. NetInfo's own `configure()` drops every listener registered before it, so call it before the Shift starts.

## Runtime

`reactNativeRuntime({ appState, randomUUID })` supplies the clocks (`Date.now()` and `performance.now()`), timers, abort controllers and randomness that Shift's core never imports itself, and maps `AppState`. A missing, `extension` or unrecognized state, or an `AppState` that is not available, is reported as `"unknown"`, which stops foreground admission. `randomUUID` is any function that returns a unique string: the examples use `expo-crypto`, and a bare React Native app can pass `react-native-uuid` or `react-native-quick-crypto` instead. The runtime is a plain object: [writing an adapter](writing-an-adapter.md#a-runtime) shows how to override one member.

## What is verified

The adapters are checked against fakes that are type-checked against the real SDK modules. They also ran on two phones, an iPhone 12 Pro and a Samsung Galaxy A14: see [what was seen](verification.md#on-real-phones). Nothing is promised about how often a system wakes an app.
