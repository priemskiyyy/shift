# @priemskiyyy/shift-react-native

The React Native runtime for Shift. `reactNativeRuntime` maps `AppState`, the host's clocks, timers, randomness and abort controllers onto the `ShiftRuntime` Shift is built on, because Shift's core never touches a host global itself. Network evidence is a separate package: [`@priemskiyyy/shift-netinfo`](../netinfo).

## Installation

```sh
pnpm add @priemskiyyy/shift @priemskiyyy/shift-react-native
```

It peers on `@priemskiyyy/shift` 0.1 and, as an optional peer, on `react-native` 0.80 up to, but not including, 0.88: the package imports nothing from it. Shift was built against the versions pinned in `compatibility.json`. The `AppState` type is checked against the oldest and newest version of the range by `pnpm test:peers`; nothing has run on a device.

## Create a runtime

```ts
import * as Crypto from "expo-crypto";
import { AppState } from "react-native";
import { reactNativeRuntime } from "@priemskiyyy/shift-react-native";

export const runtime = reactNativeRuntime({
  appState: AppState,
  randomUUID: Crypto.randomUUID,
});
```

Pass `runtime` to `new Shift({ runtime, queue, tasks, namespace })`, with a queue adapter such as the one in the [Expo setup](../../../docs/expo.md). `randomUUID` is any function that returns a unique string, such as `expo-crypto`'s, `react-native-uuid` or `react-native-quick-crypto`.

## Options

| Option       | Type           | Description                      |
| ------------ | -------------- | -------------------------------- |
| `appState`   | `AppStateLike` | React Native's `AppState`        |
| `randomUUID` | `() => string` | An application-owned UUID source |

## Behavior

- **Construction is cold.** Creating the runtime reads `AppState` and subscribes to nothing until Shift does. It copies its options.
- **Each status has one mapping.** `active`, `inactive` and `background` map to themselves. `unknown`, and `extension` (code running inside an app extension, which has no app lifecycle), map to `"unknown"`. The table covers every status in React Native's `AppStateStatus`, and a contract fails when React Native adds one. Shift admits foreground work only while the state is `active`, so the other four behave alike and differ only in what `jobs.explain()` reports.
- **Uncertain app state is `"unknown"`.** A missing state, a status a later release adds, and an `AppState` whose `isAvailable` is false all report `"unknown"`. Where the native module is missing, React Native's `addEventListener` throws, so the runtime never calls it there and `start()` still resolves.
- **The rest is the host.** Wall time is `Date.now()`, monotonic time is `performance.now()`, timers are `setTimeout`, randomness is `Math.random()` and abort controllers are `AbortController`. Nothing is polyfilled.
- **Yielding needs no timer.** Shift yields to the host between pages of jobs with `setTimeout` or `requestIdleCallback`, whichever is first. On some Android phones no timer fires while the app is hidden: [what that means for a handler](../../../docs/expo.md#the-backgroundtask-scheduler).
- **It is a plain object.** To replace one piece, spread it and override that member, as the example app's [lab clock](../../../examples/shared/src/runtime/createLabRuntime.ts) does. [Writing an adapter](../../../docs/writing-an-adapter.md#a-runtime) shows one.

## Tests

The runtime runs against an in-process fake modeled on React Native 0.86.3's `AppState`, and contract files type-check the real `AppState` against `AppStateLike`, under both the default and the `react-native-strict-api` declarations, and pin the mapping's statuses to React Native's own `AppStateStatus`. Native device certification is pending: no run on an iOS or Android device has been recorded for this package. See [verification](../../../docs/verification.md).

## License

MIT
