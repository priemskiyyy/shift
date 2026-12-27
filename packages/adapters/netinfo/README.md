# @priemskiyyy/shift-netinfo

Network evidence for Shift, over the [NetInfo](https://github.com/react-native-netinfo/react-native-netinfo) module your app already has. `netInfo` returns a `NetworkProvider`: whether the device is online and whether its connection is unmetered, each `true`, `false` or `"unknown"`. The provider only informs Shift's own preflight. It never schedules or constrains an OS callback.

## Installation

```sh
npx expo install @react-native-community/netinfo
pnpm add @priemskiyyy/shift @priemskiyyy/shift-netinfo
```

It peers on `@priemskiyyy/shift` 0.1 and `@react-native-community/netinfo` 12. A bare React Native app installs NetInfo with its package manager and runs `pod install`. Shift was built against the versions pinned in `compatibility.json`.

## Create a network provider

```ts
import NetInfo from "@react-native-community/netinfo";
import { Platform } from "react-native";
import { netInfo } from "@priemskiyyy/shift-netinfo";

export const network = netInfo({ sdk: NetInfo, platform: Platform.OS });
```

Pass `network` to `new Shift({ network, runtime, queue, tasks, namespace })`. A task opts in with `constraints: { network: "online" }` or `"unmetered"`: see [tasks](../../../docs/tasks.md#constraints-and-concurrency). NetInfo is not the only possible source: any object with `read` and `subscribe` is a `NetworkProvider`, as [writing an adapter](../../../docs/writing-an-adapter.md#a-network-provider) shows.

## Options

| Option         | Type                        | Description                                                                                                                                                    |
| -------------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sdk`          | `NetInfoLike`               | The NetInfo module: `fetch()` and `addEventListener`                                                                                                           |
| `platform`     | `"ios" \| "android" \| ...` | Pass `Platform.OS`. Only `"android"` reads NetInfo's expense flag as the system's metering answer                                                              |
| `reachability` | `"probe" \| "ignore"`       | `"probe"` (default) requires NetInfo's reachability result. `"ignore"` trusts the link state alone. Use `"ignore"` when gated jobs must run from a native wake |

## Behavior

| NetInfo reports                                               | Evidence                                                            |
| ------------------------------------------------------------- | ------------------------------------------------------------------- |
| `type: "none"` and `isConnected: false`                       | `online: false, unmetered: false`                                   |
| any other report without `isConnected: true`                  | `online: "unknown", unmetered: "unknown"`                           |
| connected, `isInternetReachable` not `true` (under `"probe"`) | `online: "unknown", unmetered: "unknown"`                           |
| connected (and reachable under `"probe"`), expensive          | `online: true, unmetered: false`                                    |
| connected (and reachable under `"probe"`), not expensive      | `online: true`, `unmetered: true` on Android, `"unknown"` elsewhere |
| connected (and reachable under `"probe"`), no expense flag    | `online: true, unmetered: "unknown"`                                |

- **Construction is cold.** `netInfo` reads and subscribes to nothing until Shift does, and it copies its options.
- **Unknown stays unknown.** Only NetInfo's explicit `none` is offline. A reachability of `false` while connected can be a validation that has not finished or a probe that failed, and Android reports `unknown` with `isConnected: false` for a transport NetInfo does not name, so neither is a verdict.
- **Metering depends on the platform.** Android asks the system whether the active network is metered. On iOS NetInfo sets the flag for a cellular link only, so a Personal Hotspot, a metered Wi-Fi network and Low Data Mode read as not expensive, and the provider reports `"unknown"` for them. On the web the flag is the data-saver preference, which is not metering. A task with `constraints: { network: "unmetered" }` therefore stays queued on iOS Wi-Fi unless you [wrap the provider](../../../docs/writing-an-adapter.md#a-network-provider) and decide that "not cellular" is enough.
- **A gated task needs `true`.** The check happens before a claim, and nothing aborts a handler whose connection drops later.
- **Evidence can be old.** `fetch()` answers with the last state that NetInfo heard of, and asks the system only while there is none. A change that was not reported, for example while the phone slept, is not seen until the next one.
- **A cold iOS wake has no reachability verdict.** NetInfo falls back to a JavaScript probe on iOS, so under `"probe"` the evidence is `"unknown"` and gated jobs stay queued during a background wake. The OS wakes the app only with a connection, so `reachability: "ignore"` is the evidence a wake can use.
- **NetInfo is borrowed.** The provider calls only `fetch()` and `addEventListener`, never `configure()` or `refresh()`, and removes only its own listener. NetInfo's `configure()` drops every listener registered before it, so call it before the Shift starts.

See also the [Expo setup](../../../docs/expo.md#network-evidence) and [lifecycle](../../../docs/lifecycle.md#network-evidence).

## Tests

The provider runs the shared `testNetworkProvider` suite on iOS, Android and the web, in both reachability modes, against an in-process fake modeled on NetInfo 12.0.1. A table of reported states, read from NetInfo's iOS, Android and web sources, pins the evidence each one gives, and contract files type-check the real module and state against `NetInfoLike` and `NetInfoStateLike`, and `Platform.OS` against `platform`, under both the default and the `react-native-strict-api` declarations. Native device certification is pending: no run on an iOS or Android device has been recorded for this package. See [verification](../../../docs/verification.md).

## License

MIT
